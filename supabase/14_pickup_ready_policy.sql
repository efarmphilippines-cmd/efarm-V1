-- =====================================================================
-- eFarm 14: "Ready for pick-up" status + the cancellation policy.
-- Run AFTER 13. Safe to run more than once. Nothing is deleted.
--
-- 1. New order status 'Ready' (shown as "Ready for pick-up"), for PICK-UP orders only (decision D5):
--      Pending → Confirmed → Ready → Completed     (a farmer may still go Confirmed → Completed)
--    Delivery orders keep Pending → Confirmed → Completed. The farmer or an admin can cancel a
--    Pending, Confirmed or Ready order; a buyer can still cancel only while Pending.
--    The buyer is notified when the order is ready. ready_at records when.
-- 2. site_content: the approved Cancellation Policy text (+ version). Everyone can read it,
--    only admins can change it (update_site_content). Each change raises the version.
-- 3. place_order_ack(): the ONLY way to place an order from now on. It checks that the buyer
--    accepted the CURRENT policy version, calls the existing place_order(), and saves the version
--    on the new orders (orders.policy_version). place_order() itself is no longer callable by users.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. READY FOR PICK-UP
-- ---------------------------------------------------------------------
alter table public.orders drop constraint if exists orders_order_status_check;
alter table public.orders add constraint orders_order_status_check
  check (order_status in ('Pending', 'Confirmed', 'Ready', 'Completed', 'Cancelled'));

alter table public.orders add column if not exists ready_at timestamptz;
comment on column public.orders.ready_at is 'When the farmer marked the pick-up order ready. Set by the database only.';

create or replace function public.orders_ready_time()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.ready_at := old.ready_at;
  end if;
  if new.order_status = 'Ready' and old.order_status is distinct from 'Ready' then
    new.ready_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.orders_ready_time() from public, anon, authenticated;

drop trigger if exists orders_ready_time on public.orders;
create trigger orders_ready_time
  before update on public.orders
  for each row execute function public.orders_ready_time();

create or replace function public.update_order_status(p_order_id bigint, p_status text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_order   orders;
  v_me      uuid := auth.uid();
  v_admin   boolean := public.is_admin();
  v_allowed boolean := false;
begin
  select * into v_order from orders where order_id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_order.farmer_id = v_me or v_admin then
    v_allowed := (v_order.order_status = 'Pending'   and p_status in ('Confirmed', 'Cancelled'))
              or (v_order.order_status = 'Confirmed' and p_status in ('Completed', 'Cancelled'))
              or (v_order.order_status = 'Confirmed' and p_status = 'Ready' and v_order.delivery_option = 'Pickup')
              or (v_order.order_status = 'Ready'     and p_status in ('Completed', 'Cancelled'));
  elsif v_order.buyer_id = v_me then
    v_allowed := v_order.order_status = 'Pending' and p_status = 'Cancelled';
  else
    raise exception 'Order not found.';
  end if;

  if not v_allowed then
    if p_status = 'Ready' and v_order.delivery_option <> 'Pickup' then
      raise exception 'Only pick-up orders can be marked ready for pick-up.';
    end if;
    raise exception 'An order that is % cannot be changed to %.', v_order.order_status, p_status;
  end if;

  if p_status = 'Cancelled' then
    update products p
    set stock = p.stock + i.quantity
    from order_items i
    where i.order_id = p_order_id and i.product_id = p.product_id;
  end if;

  update orders set order_status = p_status where order_id = p_order_id;
end;
$$;

-- buyer notification when the order is ready
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('payment_paid', 'order_confirmed',
                  'new_order', 'gcash_reference', 'farmer_payment_paid', 'order_cancelled',
                  'order_placed', 'payment_submitted', 'payment_rejected', 'payment_undone',
                  'order_completed', 'buyer_order_cancelled', 'payment_updated',          -- 12
                  'account_approved', 'account_rejected',                                  -- 13
                  'order_ready'));                                                         -- 14

create or replace function public.notify_buyer_on_ready()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_farm text := (select coalesce(nullif(btrim(farm_name), ''), full_name) from profiles where user_id = new.farmer_id);
begin
  if new.order_status = 'Ready' and old.order_status is distinct from 'Ready' then
    perform add_notification(new.buyer_id, new.order_id, 'order_ready',
      'Your order #' || public.order_no(new.order_id) || ' is ready for pick-up at ' || coalesce(v_farm, 'the farm')
      || '. Please contact the farm to arrange the pick-up time.',
      'order_ready:' || new.order_id);
  end if;
  return new;
end;
$$;

revoke execute on function public.notify_buyer_on_ready() from public, anon, authenticated;

drop trigger if exists orders_notify_buyer_ready on public.orders;
create trigger orders_notify_buyer_ready
  after update of order_status on public.orders
  for each row execute function public.notify_buyer_on_ready();

-- ---------------------------------------------------------------------
-- 2. SITE CONTENT (cancellation policy)
-- ---------------------------------------------------------------------
create table if not exists public.site_content (
  content_key  text primary key,
  title        text not null,
  body         text not null check (char_length(body) between 20 and 8000),
  version      integer not null default 1,
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles (user_id) on delete set null
);

alter table public.site_content enable row level security;

drop policy if exists "site content: everyone can read" on public.site_content;
create policy "site content: everyone can read"
  on public.site_content for select to anon, authenticated
  using (true);

revoke all on public.site_content from anon, authenticated;
grant select on public.site_content to anon, authenticated;

-- The approved wording (4 Nov 2026). Lines starting with "## " are headings on the page.
insert into public.site_content (content_key, title, body)
values ('cancellation_policy', 'Cancellation Policy',
'## Before the farmer confirms (Pending)
You can cancel your order yourself from My Orders or the order page. The products go back on sale.

## After the farmer confirms (Confirmed)
You can no longer cancel it yourself, because the farmer may already be preparing your order. Contact the farm using the number on your order page. The farmer or an eFarm admin can cancel it if there is a valid reason.

## Ready for pick-up (pick-up orders)
Once the farmer marks your order ready, you can no longer cancel it yourself. Contact the farm if you cannot pick it up.

## Completed orders
Completed orders cannot be cancelled. If something was wrong with your order, use Report a problem on the order page.

## The farmer may cancel
The farmer may cancel a Pending or Confirmed order, for example if the product is no longer available. You will be notified with the reason.

## Payments
eFarm does not hold or process money. GCash payments go directly to the farmer. If an order you already paid is cancelled, you arrange the refund directly with the farmer. If there is a problem, use Report a problem and eFarm will help.

## Cash orders
No payment is collected before delivery or pick-up, so nothing needs to be refunded.')
on conflict (content_key) do nothing;

create or replace function public.update_site_content(p_key text, p_title text, p_body text)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_version integer;
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can change this text.';
  end if;
  if p_body is null or char_length(btrim(p_body)) < 20 or char_length(p_body) > 8000 then
    raise exception 'The text must be between 20 and 8000 characters.';
  end if;
  update site_content
  set title = coalesce(nullif(btrim(p_title), ''), title), body = btrim(p_body),
      version = version + 1, updated_at = now(), updated_by = auth.uid()
  where content_key = p_key
  returning version into v_version;
  if not found then
    raise exception 'Unknown text.';
  end if;
  return v_version;
end;
$$;

revoke execute on function public.update_site_content(text, text, text) from public, anon;
grant execute on function public.update_site_content(text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. PLACE AN ORDER ONLY AFTER ACCEPTING THE CURRENT POLICY
-- ---------------------------------------------------------------------
alter table public.orders add column if not exists policy_version integer;
comment on column public.orders.policy_version is 'Version of the Cancellation Policy the buyer accepted when ordering (empty for older orders).';

create or replace function public.place_order_ack(
  p_policy_version         integer,
  p_items                  jsonb,
  p_payment_method         text,
  p_delivery_option        text,
  p_notes                  text default null,
  p_contact_name           text default null,
  p_contact_number         text default null,
  p_contact_email          text default null,
  p_delivery_address       text default null,
  p_delivery_lat           numeric default null,
  p_delivery_lng           numeric default null,
  p_delivery_instructions  text default null
)
returns setof bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_current integer := (select version from site_content where content_key = 'cancellation_policy');
  v_ids     bigint[];
begin
  if p_policy_version is null then
    raise exception 'Please read and accept the Cancellation Policy before placing your order.';
  end if;
  if v_current is not null and p_policy_version <> v_current then
    raise exception 'The Cancellation Policy was updated. Please read it again and tick the box.';
  end if;

  select array_agg(id) into v_ids
  from public.place_order(p_items, p_payment_method, p_delivery_option, null, p_notes,
                          p_contact_name, p_contact_number, p_contact_email,
                          p_delivery_address, p_delivery_lat, p_delivery_lng, p_delivery_instructions) as id;

  update orders set policy_version = p_policy_version where order_id = any (v_ids);
  return query select unnest(v_ids);
end;
$$;

revoke execute on function public.place_order_ack(integer, jsonb, text, text, text, text, text, text, text, numeric, numeric, text) from public, anon;
grant execute on function public.place_order_ack(integer, jsonb, text, text, text, text, text, text, text, numeric, numeric, text) to authenticated;

-- Users can no longer skip the policy by calling the old function directly
revoke execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text, numeric, numeric, text) from authenticated;

-- ---------------------------------------------------------------------
-- 4. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'Ready status allowed' as item,
       case when pg_get_constraintdef((select oid from pg_constraint where conname = 'orders_order_status_check')) like '%Ready%' then 'OK' else 'MISSING' end as result
union all
select 'cancellation policy text', case when exists (select 1 from site_content where content_key = 'cancellation_policy') then 'OK' else 'MISSING' end
union all
select 'place_order_ack', case when exists (select 1 from pg_proc where proname = 'place_order_ack') then 'OK' else 'MISSING' end
union all
select 'old place_order closed to users',
       case when not has_function_privilege('authenticated', 'public.place_order(jsonb, text, text, text, text, text, text, text, text, numeric, numeric, text)', 'execute') then 'OK' else 'CHECK' end
union all
select 'ready notification trigger', case when exists (select 1 from pg_trigger where tgname = 'orders_notify_buyer_ready') then 'OK' else 'MISSING' end;
