-- =====================================================================
-- eFarm 18: Refund requests, stricter "Order Received", "Overall experience" rating.
-- Run AFTER 17. Safe to run more than once. Nothing is deleted.
--
--  1. Order Received: the buyer can confirm only their own order that the farmer marked as
--     delivered / picked up AND whose payment is recorded as Paid. Confirming twice is refused.
--  2. Payments: marking a payment Paid (or Unpaid) twice is refused, so a payment cannot be
--     "confirmed" two times. Who verified it and when are still recorded (SQL 12).
--  3. Refund requests (replaces "I did not receive this order"):
--       * the buyer of a delivered / picked-up order (within 7 days of handover) says which products
--         did not arrive, explains, and may attach up to 3 photos (private bucket 'refund-files');
--       * ONE open request per order; statuses Submitted → Under Review / Awaiting Farmer Response
--         → Approved / Rejected → Resolved;
--       * the farmer is notified and can respond; admins are notified, decide and record how it was
--         settled; the buyer is notified of every update; every step is kept in refund_events;
--       * nothing is refunded, approved or rejected automatically; orders and payments are not changed.
--     An order with an open refund request is not auto-completed after 7 days.
--  4. Reviews: optional "Overall experience" stars next to quality and packaging.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. ORDER RECEIVED (buyer) — replaces the SQL 16 version
-- ---------------------------------------------------------------------
create or replace function public.confirm_received(p_order_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_o orders%rowtype;
begin
  select * into v_o from orders where order_id = p_order_id and buyer_id = auth.uid() for update;
  if not found then
    raise exception 'Order not found.';
  end if;
  if v_o.order_status = 'Completed' and v_o.received_at is not null then
    raise exception 'You already confirmed receiving this order.';
  end if;
  if v_o.order_status <> 'HandedOver' then
    raise exception 'You can confirm receipt only after the farmer marks your order as delivered or picked up.';
  end if;
  if v_o.payment_status <> 'Paid' then
    raise exception 'The payment for this order is not recorded yet. Please wait for the farmer to confirm your payment, then confirm receipt.';
  end if;
  update orders
  set order_status = 'Completed', received_at = now(), auto_completed = false
  where order_id = p_order_id;
end;
$$;

revoke execute on function public.confirm_received(bigint) from public, anon;
grant execute on function public.confirm_received(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 2. PAYMENT STATUS — same permissions as before, but no double confirmation
-- ---------------------------------------------------------------------
create or replace function public.set_payment_status(p_order_id bigint, p_status text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_now text;
begin
  if p_status not in ('Unpaid', 'Paid') then
    raise exception 'Payment status must be Unpaid or Paid.';
  end if;
  select payment_status into v_now from orders
  where order_id = p_order_id and order_status <> 'Cancelled' and (farmer_id = auth.uid() or public.is_admin())
  for update;
  if not found then
    raise exception 'Order not found or cannot be changed.';
  end if;
  if v_now = p_status then
    raise exception '%', case when p_status = 'Paid' then 'This payment is already marked as paid.' else 'This payment is already unpaid.' end;
  end if;
  update orders set payment_status = p_status where order_id = p_order_id;
end;
$$;

revoke execute on function public.set_payment_status(bigint, text) from public, anon;
grant execute on function public.set_payment_status(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. REFUND REQUESTS
-- ---------------------------------------------------------------------
create table if not exists public.refund_requests (
  refund_id         bigint generated always as identity primary key,
  order_id          bigint not null references public.orders (order_id) on delete cascade,
  buyer_id          uuid not null references public.profiles (user_id) on delete cascade,
  farmer_id         uuid not null references public.profiles (user_id) on delete cascade,
  reason            text not null check (reason in ('not_received')),
  description       text not null check (char_length(description) between 10 and 2000),
  attachments       text[] not null default '{}' check (cardinality(attachments) <= 3),
  amount_requested  numeric(12, 2) not null check (amount_requested >= 0),
  status            text not null default 'Submitted'
                    check (status in ('Submitted', 'Under Review', 'Awaiting Farmer Response', 'Approved', 'Rejected', 'Resolved')),
  farmer_response   text check (farmer_response is null or char_length(farmer_response) <= 1000),
  farmer_responded_at timestamptz,
  admin_message     text check (admin_message is null or char_length(admin_message) <= 1000),
  refund_amount     numeric(12, 2) check (refund_amount is null or refund_amount >= 0),
  refund_reference  text check (refund_reference is null or char_length(refund_reference) <= 60),
  handled_by        uuid references public.profiles (user_id) on delete set null,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- one OPEN request per order (a new one is possible after the previous one is Rejected or Resolved)
create unique index if not exists refund_requests_one_open
  on public.refund_requests (order_id) where status not in ('Rejected', 'Resolved');
create index if not exists refund_requests_buyer_idx on public.refund_requests (buyer_id);
create index if not exists refund_requests_farmer_idx on public.refund_requests (farmer_id);

create table if not exists public.refund_request_items (
  refund_id          bigint not null references public.refund_requests (refund_id) on delete cascade,
  order_item_id      bigint not null references public.order_items (order_item_id) on delete cascade,
  quantity_missing   integer not null check (quantity_missing > 0),
  primary key (refund_id, order_item_id)
);

create table if not exists public.refund_events (
  event_id     bigint generated always as identity primary key,
  refund_id    bigint not null references public.refund_requests (refund_id) on delete cascade,
  actor_id     uuid references public.profiles (user_id) on delete set null,
  actor_role   text not null check (actor_role in ('buyer', 'farmer', 'admin')),
  status       text,
  message      text check (message is null or char_length(message) <= 1000),
  created_at   timestamptz not null default now()
);
create index if not exists refund_events_refund_idx on public.refund_events (refund_id, created_at);

alter table public.refund_requests enable row level security;
alter table public.refund_request_items enable row level security;
alter table public.refund_events enable row level security;

-- the buyer who asked, the farmer of the order and admins can read; nobody writes directly
drop policy if exists "refunds: buyer, farmer or admin can read" on public.refund_requests;
create policy "refunds: buyer, farmer or admin can read"
  on public.refund_requests for select to authenticated
  using (buyer_id = auth.uid() or farmer_id = auth.uid() or public.is_admin());

drop policy if exists "refund items: same as the request" on public.refund_request_items;
create policy "refund items: same as the request"
  on public.refund_request_items for select to authenticated
  using (exists (select 1 from public.refund_requests r where r.refund_id = refund_request_items.refund_id
                 and (r.buyer_id = auth.uid() or r.farmer_id = auth.uid() or public.is_admin())));

drop policy if exists "refund events: same as the request" on public.refund_events;
create policy "refund events: same as the request"
  on public.refund_events for select to authenticated
  using (exists (select 1 from public.refund_requests r where r.refund_id = refund_events.refund_id
                 and (r.buyer_id = auth.uid() or r.farmer_id = auth.uid() or public.is_admin())));

revoke all on public.refund_requests, public.refund_request_items, public.refund_events from anon, authenticated;
grant select on public.refund_requests, public.refund_request_items, public.refund_events to authenticated;

-- Private photos: only the buyer who uploaded them and admins can open them
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('refund-files', 'refund-files', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "refund files: owner or admin can view" on storage.objects;
create policy "refund files: owner or admin can view"
  on storage.objects for select to authenticated
  using (bucket_id = 'refund-files' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

drop policy if exists "refund files: buyer uploads to own folder" on storage.objects;
create policy "refund files: buyer uploads to own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'refund-files' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_buyer());

drop policy if exists "refund files: owner removes unsent photos" on storage.objects;
create policy "refund files: owner removes unsent photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'refund-files' and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.refund_requests r where storage.objects.name = any (r.attachments)));

-- ---------------------------------------------------------------------
-- 4. NOTIFICATION KINDS (lists repeat every earlier kind)
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('payment_paid', 'order_confirmed',
                  'new_order', 'gcash_reference', 'farmer_payment_paid', 'order_cancelled',
                  'order_placed', 'payment_submitted', 'payment_rejected', 'payment_undone',
                  'order_completed', 'buyer_order_cancelled', 'payment_updated',          -- 12
                  'account_approved', 'account_rejected',                                  -- 13
                  'order_ready',                                                           -- 14
                  'report_update',                                                         -- 15
                  'order_out_for_delivery', 'order_handed_over', 'order_received',         -- 16
                  'new_review', 'review_hidden', 'review_shown',                           -- 17
                  'refund_request', 'refund_update'));                                     -- 18

alter table public.admin_notifications drop constraint if exists admin_notifications_kind_check;
alter table public.admin_notifications add constraint admin_notifications_kind_check
  check (kind in ('new_consumer', 'new_farmer', 'new_order', 'order_paid', 'order_cancelled',  -- 10
                  'payment_rejected',                                                           -- 12
                  'verification_submitted', 'farmer_reviewed',                                  -- 13
                  'report_submitted',                                                           -- 15
                  'low_review',                                                                 -- 17
                  'refund_submitted', 'refund_farmer_response'));                               -- 18

alter table public.admin_notifications add column if not exists refund_id bigint references public.refund_requests (refund_id) on delete set null;

-- ---------------------------------------------------------------------
-- 5. BUYER: submit a refund request
--    p_items: [{"order_item_id": 12, "quantity": 2}, ...] — which products did not arrive, and how many
-- ---------------------------------------------------------------------
create or replace function public.submit_refund_request(p_order_id bigint, p_reason text, p_items jsonb,
                                                        p_description text, p_attachments text[] default '{}')
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_me      uuid := auth.uid();
  v_o       orders%rowtype;
  v_id      bigint;
  v_item    jsonb;
  v_line    order_items%rowtype;
  v_qty     integer;
  v_amount  numeric(12, 2) := 0;
  v_path    text;
  v_desc    text := btrim(coalesce(p_description, ''));
  v_name    text := (select full_name from profiles where user_id = auth.uid());
  v_since   timestamptz;
  v_key     text;
begin
  if not public.is_active_buyer() then
    raise exception 'Only buyer accounts can request a refund.';
  end if;
  select * into v_o from orders where order_id = p_order_id and buyer_id = v_me;
  if not found then
    raise exception 'You can only request a refund for your own orders.';
  end if;
  if v_o.order_status not in ('HandedOver', 'Completed') then
    raise exception 'You can request a refund after the farmer marks the order as delivered or picked up.';
  end if;
  v_since := coalesce(v_o.handed_over_at, v_o.completed_at, v_o.order_date);
  if v_since < now() - interval '7 days' then
    raise exception 'Refund requests can be sent within 7 days after the order was delivered or picked up. Please use Feedback & Reports instead.';
  end if;
  if exists (select 1 from refund_requests where order_id = p_order_id and status not in ('Rejected', 'Resolved')) then
    raise exception 'You already have an open refund request for this order.';
  end if;
  if p_reason is null or p_reason not in ('not_received') then
    raise exception 'Choose a reason.';
  end if;
  if char_length(v_desc) < 10 or char_length(v_desc) > 2000 then
    raise exception 'Please explain what happened (10 to 2000 characters).';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Choose the products that you did not receive.';
  end if;
  if cardinality(coalesce(p_attachments, '{}')) > 3 then
    raise exception 'You can attach up to 3 photos.';
  end if;
  foreach v_path in array coalesce(p_attachments, '{}') loop
    if v_path not like v_me::text || '/%'
       or not exists (select 1 from storage.objects where bucket_id = 'refund-files' and name = v_path) then
      raise exception 'A photo could not be found. Please attach it again.';
    end if;
  end loop;

  insert into refund_requests (order_id, buyer_id, farmer_id, reason, description, attachments, amount_requested)
  values (p_order_id, v_me, v_o.farmer_id, p_reason, v_desc, coalesce(p_attachments, '{}'), 0)
  returning refund_id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_line from order_items
    where order_item_id = (v_item ->> 'order_item_id')::bigint and order_id = p_order_id;
    if not found then
      raise exception 'A chosen product is not part of this order.';
    end if;
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > v_line.quantity then
      raise exception 'The missing quantity must be between 1 and the quantity you ordered.';
    end if;
    insert into refund_request_items (refund_id, order_item_id, quantity_missing) values (v_id, v_line.order_item_id, v_qty);
    v_amount := v_amount + v_qty * v_line.unit_price;
  end loop;
  update refund_requests set amount_requested = v_amount where refund_id = v_id;

  insert into refund_events (refund_id, actor_id, actor_role, status, message)
  values (v_id, v_me, 'buyer', 'Submitted', left(v_desc, 1000));

  v_key := 'refund:' || v_id;
  perform add_notification(v_o.farmer_id, p_order_id, 'refund_request',
    coalesce(v_name, 'A buyer') || ' requested a refund for Order #' || public.order_no(p_order_id)
    || ' (products not received, about ₱' || to_char(v_amount, 'FM999,999,990.00') || '). Please respond.',
    v_key, '/farmer/refunds?open=' || v_id);
  perform notify_admins('refund_submitted',
    coalesce(v_name, 'A buyer') || ' requested a refund for Order #' || public.order_no(p_order_id)
    || ': products not received (about ₱' || to_char(v_amount, 'FM999,999,990.00') || ').',
    p_order_id, v_me, v_key);
  update admin_notifications set refund_id = v_id where event_key = v_key;
  return v_id;
end;
$$;

revoke execute on function public.submit_refund_request(bigint, text, jsonb, text, text[]) from public, anon;
grant execute on function public.submit_refund_request(bigint, text, jsonb, text, text[]) to authenticated;

-- ---------------------------------------------------------------------
-- 6. FARMER: respond to a refund request
-- ---------------------------------------------------------------------
create or replace function public.farmer_respond_refund(p_refund_id bigint, p_message text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r     refund_requests%rowtype;
  v_msg   text := btrim(coalesce(p_message, ''));
  v_when  timestamptz := now();
  v_farm  text;
  v_key   text;
begin
  select * into v_r from refund_requests where refund_id = p_refund_id and farmer_id = auth.uid() for update;
  if not found then
    raise exception 'Refund request not found.';
  end if;
  if v_r.status in ('Rejected', 'Resolved') then
    raise exception 'This refund request is already closed.';
  end if;
  if char_length(v_msg) < 5 or char_length(v_msg) > 1000 then
    raise exception 'Please write your response (5 to 1000 characters).';
  end if;

  update refund_requests
  set farmer_response = v_msg, farmer_responded_at = v_when, updated_at = v_when,
      status = case when status = 'Awaiting Farmer Response' then 'Under Review' else status end
  where refund_id = p_refund_id;
  insert into refund_events (refund_id, actor_id, actor_role, status, message)
  values (p_refund_id, auth.uid(), 'farmer',
          case when v_r.status = 'Awaiting Farmer Response' then 'Under Review' else null end, v_msg);

  v_farm := (select coalesce(farm_name, full_name) from profiles where user_id = auth.uid());
  v_key := 'refund_farmer:' || p_refund_id || ':' || (extract(epoch from v_when) * 1000000)::bigint;
  perform add_notification(v_r.buyer_id, v_r.order_id, 'refund_update',
    coalesce(v_farm, 'The farmer') || ' responded to your refund request #RF-' || lpad(p_refund_id::text, 5, '0') || '.',
    v_key, '/account/refunds?open=' || p_refund_id);
  perform notify_admins('refund_farmer_response',
    coalesce(v_farm, 'The farmer') || ' responded to refund request #RF-' || lpad(p_refund_id::text, 5, '0')
    || ' (Order #' || public.order_no(v_r.order_id) || ').',
    v_r.order_id, v_r.buyer_id, v_key);
  update admin_notifications set refund_id = p_refund_id where event_key = v_key;
end;
$$;

revoke execute on function public.farmer_respond_refund(bigint, text) from public, anon;
grant execute on function public.farmer_respond_refund(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. ADMIN: change the status, message the buyer, record how it was settled
--    Approved / Rejected / Resolved need a message to the buyer. Rejected and Resolved are final.
--    "Resolved" is only for a request that was actually settled (refund sent, items delivered, …).
-- ---------------------------------------------------------------------
create or replace function public.admin_update_refund(p_refund_id bigint, p_status text, p_message text default null,
                                                      p_refund_amount numeric default null, p_refund_reference text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r     refund_requests%rowtype;
  v_msg   text := nullif(btrim(coalesce(p_message, '')), '');
  v_ref   text := nullif(btrim(coalesce(p_refund_reference, '')), '');
  v_when  timestamptz := now();
  v_total numeric;
  v_no    text := '#RF-' || lpad(p_refund_id::text, 5, '0');
  v_key   text;
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can update refund requests.';
  end if;
  if p_status not in ('Under Review', 'Awaiting Farmer Response', 'Approved', 'Rejected', 'Resolved') then
    raise exception 'Unknown status.';
  end if;
  select * into v_r from refund_requests where refund_id = p_refund_id for update;
  if not found then
    raise exception 'Refund request not found.';
  end if;
  if v_r.status in ('Rejected', 'Resolved') then
    raise exception 'This refund request is already closed.';
  end if;
  if p_status = v_r.status and v_msg is null then
    raise exception 'Nothing changed.';
  end if;
  if p_status in ('Approved', 'Rejected', 'Resolved') and v_msg is null then
    raise exception 'Please write a message to the buyer explaining the decision.';
  end if;
  if v_msg is not null and char_length(v_msg) > 1000 then
    raise exception 'The message can be at most 1000 characters.';
  end if;
  if p_refund_amount is not null then
    v_total := (select total_amount from orders where order_id = v_r.order_id);
    if p_status <> 'Resolved' then
      raise exception 'Record the refunded amount only when marking the request Resolved.';
    end if;
    if p_refund_amount < 0 or p_refund_amount > v_total then
      raise exception 'The refunded amount must be between ₱0 and the order total.';
    end if;
    if p_refund_amount > 0 and v_ref is null then
      raise exception 'Add the refund reference (e.g. the GCash reference of the refund) for the refunded amount.';
    end if;
  end if;

  update refund_requests
  set status = p_status,
      admin_message = coalesce(v_msg, admin_message),
      refund_amount = case when p_status = 'Resolved' then p_refund_amount else refund_amount end,
      refund_reference = case when p_status = 'Resolved' then v_ref else refund_reference end,
      resolved_at = case when p_status in ('Rejected', 'Resolved') then v_when else null end,
      handled_by = auth.uid(), updated_at = v_when
  where refund_id = p_refund_id;

  insert into refund_events (refund_id, actor_id, actor_role, status, message)
  values (p_refund_id, auth.uid(), 'admin', case when p_status <> v_r.status then p_status else null end,
          left(concat_ws(' ', v_msg,
            case when p_status = 'Resolved' and p_refund_amount > 0
                 then '(Refunded ₱' || to_char(p_refund_amount, 'FM999,999,990.00') || ', reference ' || v_ref || ')' end), 1000));

  v_key := 'refund_admin:' || p_refund_id || ':' || (extract(epoch from v_when) * 1000000)::bigint;
  perform add_notification(v_r.buyer_id, v_r.order_id, 'refund_update',
    'Your refund request ' || v_no || ' is now ' || p_status || '.' || coalesce(' eFarm: ' || left(v_msg, 200), ''),
    v_key, '/account/refunds?open=' || p_refund_id);
  if p_status <> v_r.status then
    perform add_notification(v_r.farmer_id, v_r.order_id, 'refund_request',
      'Refund request ' || v_no || ' (Order #' || public.order_no(v_r.order_id) || ') is now ' || p_status
      || case when p_status = 'Awaiting Farmer Response' then '. eFarm is waiting for your response.' else '.' end,
      v_key || ':f', '/farmer/refunds?open=' || p_refund_id);
  end if;
end;
$$;

revoke execute on function public.admin_update_refund(bigint, text, text, numeric, text) from public, anon;
grant execute on function public.admin_update_refund(bigint, text, text, numeric, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. AUTO-COMPLETE: also wait while a refund request is open (replaces the SQL 16 version)
-- ---------------------------------------------------------------------
create or replace function public.auto_complete_handed_over()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_count integer;
begin
  update orders o
  set order_status = 'Completed', auto_completed = true
  where o.order_status = 'HandedOver'
    and o.handed_over_at < now() - interval '7 days'
    and not exists (select 1 from feedback_reports r
                    where r.order_id = o.order_id and r.status in ('Pending', 'Under Review'))
    and not exists (select 1 from refund_requests f
                    where f.order_id = o.order_id and f.status not in ('Rejected', 'Resolved'));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.auto_complete_handed_over() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. REVIEWS: optional "Overall experience" stars
-- ---------------------------------------------------------------------
alter table public.product_reviews add column if not exists experience_rating smallint check (experience_rating between 1 and 5);

create or replace view public.public_reviews as
  select review_id, product_id, farmer_id, reviewer_name, rating, quality_rating, packaging_rating,
         comment, created_at, updated_at, experience_rating
  from public.product_reviews
  where not is_hidden;

create or replace view public.product_rating_summary as
  select product_id,
         count(*)::int                                  as review_count,
         round(avg(rating), 1)                          as avg_rating,
         round(avg(quality_rating), 1)                  as avg_quality,
         round(avg(packaging_rating), 1)                as avg_packaging,
         count(*) filter (where rating = 5)::int        as stars_5,
         count(*) filter (where rating = 4)::int        as stars_4,
         count(*) filter (where rating = 3)::int        as stars_3,
         count(*) filter (where rating = 2)::int        as stars_2,
         count(*) filter (where rating = 1)::int        as stars_1,
         round(avg(experience_rating), 1)               as avg_experience
  from public.product_reviews
  where not is_hidden
  group by product_id;

grant select on public.public_reviews, public.product_rating_summary to anon, authenticated;

-- submit_review gets one more optional argument (p_experience). The old 5-argument version is replaced.
drop function if exists public.submit_review(bigint, int, int, int, text);
create or replace function public.submit_review(p_order_item_id bigint, p_rating int,
                                                p_quality int default null, p_packaging int default null,
                                                p_comment text default null, p_experience int default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_me       uuid := auth.uid();
  v_item     record;
  v_old      product_reviews%rowtype;
  v_id       bigint;
  v_comment  text := nullif(btrim(coalesce(p_comment, '')), '');
  v_name     text;
  v_full     text;
  v_when     timestamptz := now();
begin
  if not public.is_active_buyer() then
    raise exception 'Only buyer accounts can rate products.';
  end if;
  select i.order_item_id, i.order_id, i.product_id, o.farmer_id, o.order_status, p.product_name
    into v_item
  from order_items i
  join orders o on o.order_id = i.order_id
  join products p on p.product_id = i.product_id
  where i.order_item_id = p_order_item_id and o.buyer_id = v_me;
  if not found then
    raise exception 'You can only rate products from your own orders.';
  end if;
  if v_item.order_status <> 'Completed' then
    raise exception 'You can rate this product after the order is completed (after you confirm receiving it).';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars.';
  end if;
  if (p_quality is not null and p_quality not between 1 and 5) or (p_packaging is not null and p_packaging not between 1 and 5)
     or (p_experience is not null and p_experience not between 1 and 5) then
    raise exception 'Quality, packaging and experience ratings must be 1 to 5 stars.';
  end if;
  if v_comment is not null and char_length(v_comment) > 1000 then
    raise exception 'The comment can be at most 1000 characters.';
  end if;

  select * into v_old from product_reviews where order_item_id = p_order_item_id for update;
  if found then
    if v_old.is_hidden then
      raise exception 'This review was hidden by eFarm and can no longer be edited.';
    end if;
    if v_old.created_at < v_when - interval '30 days' then
      raise exception 'Reviews can be edited for 30 days after posting.';
    end if;
    update product_reviews
    set rating = p_rating, quality_rating = p_quality, packaging_rating = p_packaging, experience_rating = p_experience,
        comment = v_comment, updated_at = v_when
    where review_id = v_old.review_id;
    v_id := v_old.review_id;
  else
    v_full := btrim(coalesce((select full_name from profiles where user_id = v_me), ''));
    v_name := coalesce(nullif(split_part(v_full, ' ', 1), ''), 'Buyer');
    if position(' ' in v_full) > 0 then
      v_name := v_name || ' ' || upper(left(regexp_replace(v_full, '^.*\s', ''), 1)) || '.';
    end if;
    insert into product_reviews (order_item_id, order_id, product_id, farmer_id, buyer_id, reviewer_name,
                                 rating, quality_rating, packaging_rating, experience_rating, comment)
    values (p_order_item_id, v_item.order_id, v_item.product_id, v_item.farmer_id, v_me, left(v_name, 60),
            p_rating, p_quality, p_packaging, p_experience, v_comment)
    returning review_id into v_id;

    perform add_notification(v_item.farmer_id, v_item.order_id, 'new_review',
      v_name || ' rated ' || v_item.product_name || ' ' || p_rating || ' out of 5 stars'
      || coalesce(': "' || left(v_comment, 120) || case when char_length(v_comment) > 120 then '…' else '' end || '"', '.'),
      'new_review:' || v_id, '/product?id=' || v_item.product_id || '&focus=reviews');
  end if;

  if p_rating <= 2 and (v_old.review_id is null or v_old.rating > 2) then
    perform notify_admins('low_review',
      review_buyer_name(v_me) || ' gave ' || v_item.product_name || ' ' || p_rating || ' star' || case when p_rating = 1 then '' else 's' end
      || ' (Order #' || public.order_no(v_item.order_id) || ').',
      v_item.order_id, v_me, 'low_review:' || v_id || ':' || (extract(epoch from v_when) * 1000000)::bigint);
    update admin_notifications set review_id = v_id where event_key = 'low_review:' || v_id || ':' || (extract(epoch from v_when) * 1000000)::bigint;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.submit_review(bigint, int, int, int, text, int) from public, anon;
grant execute on function public.submit_review(bigint, int, int, int, text, int) to authenticated;

-- ---------------------------------------------------------------------
-- 10. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'refund tables + RLS' as item,
       case when (select bool_and(relrowsecurity) from pg_class
                  where oid in ('public.refund_requests'::regclass, 'public.refund_request_items'::regclass, 'public.refund_events'::regclass))
            then 'OK' else 'MISSING' end as status
union all
select 'refund functions',
       case when to_regprocedure('public.submit_refund_request(bigint,text,jsonb,text,text[])') is not null
                 and to_regprocedure('public.farmer_respond_refund(bigint,text)') is not null
                 and to_regprocedure('public.admin_update_refund(bigint,text,text,numeric,text)') is not null then 'OK' else 'MISSING' end
union all
select 'private refund-files bucket',
       case when exists (select 1 from storage.buckets where id = 'refund-files' and not public) then 'OK' else 'MISSING' end
union all
select 'reviews: overall experience',
       case when to_regprocedure('public.submit_review(bigint,int,int,int,text,int)') is not null
                 and exists (select 1 from information_schema.columns where table_name = 'product_reviews' and column_name = 'experience_rating')
            then 'OK' else 'MISSING' end;
