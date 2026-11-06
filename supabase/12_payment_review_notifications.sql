-- =====================================================================
-- eFarm 12: payment validation (confirm / reject), payment history,
--           complete buyer + farmer order notifications.
-- Run AFTER 01–11. Safe to run more than once. Nothing is deleted.
--
-- What changes
--  1. notifications: "one per order per kind" becomes "one per EVENT" (event_key),
--     so a second real event (e.g. a second rejected payment) is not silently lost,
--     while true duplicates are still impossible. order_id may be empty and a link
--     can be stored (used later for account / report notifications).
--     The two existing notification triggers (07, 09) are replaced to use it.
--  2. orders: who verified the payment, and the reason when a payment is rejected;
--     an optional cancel reason.
--  3. payment_events: read-only history of every payment step (submitted, updated,
--     rejected, verified, changed back to unpaid) with who and when.
--  4. reject_payment(order, reason): the farmer of that order (or an admin) says the
--     money was not found. The order stays UNPAID; the buyer can send corrected details.
--  5. cancel_order(order, reason): cancel with an optional reason (same rules as
--     update_order_status, which still works).
--  6. New notifications
--       buyer : order placed, payment details submitted, payment not verified,
--               order cancelled (with reason), order completed, payment changed back to unpaid
--       farmer: payment details updated (new reference / new receipt)
--       admins: payment not verified
-- Payments are still only marked Paid through set_payment_status() by the farmer or an admin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. NOTIFICATIONS: one row per event
-- ---------------------------------------------------------------------
alter table public.notifications add column if not exists event_key text;
alter table public.notifications add column if not exists link text;
alter table public.notifications alter column order_id drop not null;

update public.notifications
set event_key = kind || ':' || coalesce(order_id::text, '') || ':' || user_id::text
where event_key is null;

alter table public.notifications alter column event_key set not null;
alter table public.notifications drop constraint if exists notifications_one_per_event;
create unique index if not exists notifications_event_key on public.notifications (event_key);

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('payment_paid', 'order_confirmed',                                         -- buyers (07)
                  'new_order', 'gcash_reference', 'farmer_payment_paid', 'order_cancelled',  -- farmers (09)
                  'order_placed', 'payment_submitted', 'payment_rejected', 'payment_undone',  -- buyers (12)
                  'order_completed', 'buyer_order_cancelled',
                  'payment_updated'));                                                       -- farmers (12)

-- The only way rows are written (triggers + functions below). Same event twice = ignored.
create or replace function public.add_notification(p_user uuid, p_order bigint, p_kind text, p_message text, p_key text, p_link text default null)
returns void
language sql security definer set search_path = public
as $$
  insert into notifications (user_id, order_id, kind, message, event_key, link)
  values (p_user, p_order, p_kind, p_message, p_key, p_link)
  on conflict (event_key) do nothing;
$$;

revoke execute on function public.add_notification(uuid, bigint, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. ORDERS: payment review + cancel reason
-- ---------------------------------------------------------------------
alter table public.orders add column if not exists payment_verified_by   uuid references public.profiles (user_id) on delete set null;
alter table public.orders add column if not exists payment_rejected_at   timestamptz;
alter table public.orders add column if not exists payment_reject_reason text;
alter table public.orders add column if not exists cancel_reason         text;

comment on column public.orders.payment_verified_by   is 'Who marked the payment Paid (the farmer or an admin). Set by the database only.';
comment on column public.orders.payment_rejected_at   is 'When the farmer/admin said the GCash payment was not found. Cleared when the buyer sends new details.';
comment on column public.orders.payment_reject_reason is 'Reason shown to the buyer for the rejected payment.';
comment on column public.orders.cancel_reason         is 'Optional reason given when the order was cancelled.';

-- Database-only bookkeeping (website users cannot write orders directly anyway: they only have SELECT)
create or replace function public.orders_payment_review()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.payment_status is distinct from old.payment_status then
    if new.payment_status = 'Paid' then
      new.payment_verified_by   := auth.uid();
      new.payment_rejected_at   := null;
      new.payment_reject_reason := null;
    else
      new.payment_verified_by := null;
    end if;
  end if;
  -- New payment details from the buyer replace an earlier rejection
  if new.payment_submitted_at is distinct from old.payment_submitted_at and new.payment_submitted_at is not null then
    new.payment_rejected_at   := null;
    new.payment_reject_reason := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.orders_payment_review() from public, anon, authenticated;

drop trigger if exists orders_payment_review on public.orders;
create trigger orders_payment_review
  before update on public.orders
  for each row execute function public.orders_payment_review();

-- ---------------------------------------------------------------------
-- 3. PAYMENT HISTORY (read-only for everyone; written by the trigger below)
-- ---------------------------------------------------------------------
create table if not exists public.payment_events (
  event_id      bigint generated always as identity primary key,
  order_id      bigint not null references public.orders (order_id) on delete cascade,
  kind          text not null check (kind in ('submitted', 'updated', 'rejected', 'verified', 'undone')),
  actor_id      uuid references public.profiles (user_id) on delete set null,
  reference     text,
  receipt_path  text,
  amount        numeric(10, 2),
  reason        text,
  created_at    timestamptz not null default now()
);

create index if not exists payment_events_order_idx on public.payment_events (order_id, created_at);

alter table public.payment_events enable row level security;

drop policy if exists "payment events: buyer, farmer or admin can read" on public.payment_events;
create policy "payment events: buyer, farmer or admin can read"
  on public.payment_events for select to authenticated
  using (exists (select 1 from public.orders o
                 where o.order_id = payment_events.order_id
                   and (o.buyer_id = auth.uid() or o.farmer_id = auth.uid() or public.is_admin())));

revoke all on public.payment_events from anon, authenticated;
grant select on public.payment_events to authenticated;

create or replace function public.orders_payment_history()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.payment_submitted_at is distinct from old.payment_submitted_at and new.payment_submitted_at is not null then
    insert into payment_events (order_id, kind, actor_id, reference, receipt_path, amount)
    values (new.order_id, case when old.payment_submitted_at is null then 'submitted' else 'updated' end,
            auth.uid(), new.gcash_reference, new.receipt_path, new.total_amount);
  end if;
  if new.payment_rejected_at is distinct from old.payment_rejected_at and new.payment_rejected_at is not null then
    insert into payment_events (order_id, kind, actor_id, reference, amount, reason)
    values (new.order_id, 'rejected', auth.uid(), new.gcash_reference, new.total_amount, new.payment_reject_reason);
  end if;
  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    insert into payment_events (order_id, kind, actor_id, reference, amount)
    values (new.order_id, 'verified', auth.uid(), new.gcash_reference, new.total_amount);
  elsif new.payment_status = 'Unpaid' and old.payment_status = 'Paid' then
    insert into payment_events (order_id, kind, actor_id, reference, amount)
    values (new.order_id, 'undone', auth.uid(), new.gcash_reference, new.total_amount);
  end if;
  return new;
end;
$$;

revoke execute on function public.orders_payment_history() from public, anon, authenticated;

drop trigger if exists orders_payment_history on public.orders;
create trigger orders_payment_history
  after update on public.orders
  for each row execute function public.orders_payment_history();

-- ---------------------------------------------------------------------
-- 4. REJECT A PAYMENT (farmer of the order, or an admin)
-- ---------------------------------------------------------------------
create or replace function public.reject_payment(p_order_id bigint, p_reason text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_reason is null or char_length(v_reason) < 5 or char_length(v_reason) > 300 then
    raise exception 'Please give a reason (5 to 300 characters) so the buyer knows what to check.';
  end if;

  update orders
  set payment_rejected_at = now(), payment_reject_reason = v_reason
  where order_id = p_order_id
    and (farmer_id = auth.uid() or public.is_admin())
    and payment_method = 'GCash'
    and payment_status = 'Unpaid'
    and gcash_reference is not null
    and payment_rejected_at is null           -- already rejected: wait for new details
    and order_status <> 'Cancelled';

  if not found then
    raise exception 'This payment cannot be rejected (already paid, already rejected, cancelled, or no details were sent).';
  end if;
end;
$$;

revoke execute on function public.reject_payment(bigint, text) from public, anon;
grant execute on function public.reject_payment(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. CANCEL WITH A REASON (the status rules stay in update_order_status)
-- ---------------------------------------------------------------------
create or replace function public.cancel_order(p_order_id bigint, p_reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'The reason can be at most 300 characters.';
  end if;
  -- the reason is saved first so the notifications can include it; if the status
  -- change below is not allowed, the whole call is undone
  update orders set cancel_reason = v_reason
  where order_id = p_order_id
    and (buyer_id = auth.uid() or farmer_id = auth.uid() or public.is_admin());
  perform public.update_order_status(p_order_id, 'Cancelled');
end;
$$;

revoke execute on function public.cancel_order(bigint, text) from public, anon;
grant execute on function public.cancel_order(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. NOTIFICATIONS (replaces the 07 and 09 trigger functions)
-- ---------------------------------------------------------------------
create or replace function public.order_no(p_id bigint)
returns text language sql immutable as $$
  select 'EF-' || lpad(p_id::text, greatest(5, char_length(p_id::text)), '0');
$$;

-- BUYER
create or replace function public.notify_buyer_on_order_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no  text := public.order_no(new.order_id);
  v_me  uuid := auth.uid();
  v_farm text := (select coalesce(nullif(btrim(farm_name), ''), full_name) from profiles where user_id = new.farmer_id);
  v_tag text;
begin
  if tg_op = 'INSERT' then
    perform add_notification(new.buyer_id, new.order_id, 'order_placed',
      'Your order #' || v_no || ' was placed with ' || coalesce(v_farm, 'the farm') || '. The farmer will review it.',
      'order_placed:' || new.order_id);
    return new;
  end if;

  -- Payment details sent / updated by the buyer
  if new.payment_submitted_at is distinct from old.payment_submitted_at and new.payment_submitted_at is not null then
    v_tag := (extract(epoch from new.payment_submitted_at) * 1000000)::bigint::text;
    perform add_notification(new.buyer_id, new.order_id, 'payment_submitted',
      'Your GCash payment details for Order #' || v_no || ' (reference ' || coalesce(new.gcash_reference, '—')
      || ') were sent. The farmer will check them before marking the order as paid.',
      'payment_submitted:' || new.order_id || ':' || v_tag);
  end if;

  -- Payment not found by the farmer
  if new.payment_rejected_at is distinct from old.payment_rejected_at and new.payment_rejected_at is not null then
    v_tag := (extract(epoch from new.payment_rejected_at) * 1000000)::bigint::text;
    perform add_notification(new.buyer_id, new.order_id, 'payment_rejected',
      'Your payment for Order #' || v_no || ' could not be verified: ' || coalesce(new.payment_reject_reason, 'please check your details')
      || '. Please check and send your payment details again.',
      'payment_rejected:' || new.order_id || ':' || v_tag);
  end if;

  -- Payment verified (once per order, as before)
  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    perform add_notification(new.buyer_id, new.order_id, 'payment_paid',
      'Your payment for Order #' || v_no || ' has been marked as paid.', 'payment_paid:' || new.order_id || ':' || new.buyer_id);
  elsif new.payment_status = 'Unpaid' and old.payment_status = 'Paid' then
    perform add_notification(new.buyer_id, new.order_id, 'payment_undone',
      'The payment for Order #' || v_no || ' was changed back to Unpaid. The farmer will contact you if anything is needed.',
      'payment_undone:' || new.order_id || ':' || (extract(epoch from now()) * 1000000)::bigint);
  end if;

  if new.order_status is distinct from old.order_status then
    if new.order_status = 'Confirmed' and old.order_status = 'Pending' then
      perform add_notification(new.buyer_id, new.order_id, 'order_confirmed',
        case when v_me = new.farmer_id then 'Your order #' || v_no || ' has been confirmed by the farmer.'
             else 'Your order #' || v_no || ' has been confirmed.' end,
        'order_confirmed:' || new.order_id || ':' || new.buyer_id);
    elsif new.order_status = 'Completed' then
      perform add_notification(new.buyer_id, new.order_id, 'order_completed',
        'Your order #' || v_no || ' was marked as completed. Thank you for buying from ' || coalesce(v_farm, 'the farm') || '!',
        'order_completed:' || new.order_id);
    elsif new.order_status = 'Cancelled' and (v_me is null or v_me <> new.buyer_id) then
      perform add_notification(new.buyer_id, new.order_id, 'buyer_order_cancelled',
        'Your order #' || v_no || ' was cancelled by '
        || case when v_me = new.farmer_id then 'the farmer' else 'eFarm' end
        || coalesce('. Reason: ' || new.cancel_reason, '') || '.',
        'buyer_order_cancelled:' || new.order_id);
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.notify_buyer_on_order_change() from public, anon, authenticated;

drop trigger if exists orders_notify_buyer on public.orders;
create trigger orders_notify_buyer
  after update of payment_status, order_status, payment_submitted_at, payment_rejected_at on public.orders
  for each row execute function public.notify_buyer_on_order_change();

drop trigger if exists orders_notify_buyer_new on public.orders;
create trigger orders_notify_buyer_new
  after insert on public.orders
  for each row execute function public.notify_buyer_on_order_change();

-- FARMER
create or replace function public.notify_farmer_on_order()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no  text := public.order_no(new.order_id);
  v_me  uuid := auth.uid();
begin
  if v_me is not null and v_me = new.farmer_id then
    return new;                       -- the farmer did it themselves
  end if;

  if tg_op = 'INSERT' then
    perform add_notification(new.farmer_id, new.order_id, 'new_order',
      'You received a new order. Order #' || v_no || ' is waiting for your review.', 'new_order:' || new.order_id || ':' || new.farmer_id);
    return new;
  end if;

  if new.payment_submitted_at is distinct from old.payment_submitted_at and new.payment_submitted_at is not null then
    if old.payment_submitted_at is null and old.gcash_reference is null then
      perform add_notification(new.farmer_id, new.order_id, 'gcash_reference',
        'The buyer sent GCash reference ' || coalesce(new.gcash_reference, '—')
        || case when new.receipt_path is not null then ' with a receipt photo' else '' end
        || ' for Order #' || v_no || '. Check it in your GCash app before marking the order as paid.',
        'gcash_reference:' || new.order_id || ':' || new.farmer_id);
    else
      perform add_notification(new.farmer_id, new.order_id, 'payment_updated',
        'The buyer updated the payment details for Order #' || v_no || ' (reference ' || coalesce(new.gcash_reference, '—')
        || case when new.receipt_path is not null then ', receipt photo attached' else '' end
        || '). Check it in your GCash app before marking the order as paid.',
        'payment_updated:' || new.order_id || ':' || (extract(epoch from new.payment_submitted_at) * 1000000)::bigint);
    end if;
  end if;

  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    perform add_notification(new.farmer_id, new.order_id, 'farmer_payment_paid',
      'Payment for Order #' || v_no || ' has been marked as paid.', 'farmer_payment_paid:' || new.order_id || ':' || new.farmer_id);
  end if;

  if new.order_status = 'Cancelled' and old.order_status is distinct from 'Cancelled' then
    perform add_notification(new.farmer_id, new.order_id, 'order_cancelled',
      case when v_me = new.buyer_id then 'Order #' || v_no || ' has been cancelled by the buyer. The stock was put back.'
           else 'Order #' || v_no || ' has been cancelled. The stock was put back.' end
      || coalesce(' Reason: ' || new.cancel_reason, ''),
      'order_cancelled:' || new.order_id || ':' || new.farmer_id);
  end if;

  return new;
end;
$$;

revoke execute on function public.notify_farmer_on_order() from public, anon, authenticated;

drop trigger if exists orders_notify_farmer_change on public.orders;
create trigger orders_notify_farmer_change
  after update of payment_status, order_status, payment_submitted_at on public.orders
  for each row execute function public.notify_farmer_on_order();
-- (orders_notify_farmer_new from 09 keeps calling the function above on new orders)

-- ADMINS: a rejected payment needs attention
alter table public.admin_notifications drop constraint if exists admin_notifications_kind_check;
alter table public.admin_notifications add constraint admin_notifications_kind_check
  check (kind in ('new_consumer', 'new_farmer', 'new_order', 'order_paid', 'order_cancelled',   -- 10
                  'payment_rejected'));                                                          -- 12

create or replace function public.notify_admins_on_payment_reject()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.payment_rejected_at is not null and new.payment_rejected_at is distinct from old.payment_rejected_at then
    perform notify_admins('payment_rejected',
      'The GCash payment for Order #' || public.order_no(new.order_id) || ' was not verified: ' || coalesce(new.payment_reject_reason, '') || '.',
      new.order_id, null, 'payment_rejected:' || new.order_id || ':' || (extract(epoch from new.payment_rejected_at) * 1000000)::bigint);
  end if;
  return new;
end;
$$;

revoke execute on function public.notify_admins_on_payment_reject() from public, anon, authenticated;

drop trigger if exists orders_notify_admins_reject on public.orders;
create trigger orders_notify_admins_reject
  after update of payment_rejected_at on public.orders
  for each row execute function public.notify_admins_on_payment_reject();

-- The admin "cancelled" message now includes the reason
create or replace function public.notify_admins_on_order()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no   text := public.order_no(new.order_id);
  v_farm text := (select coalesce(nullif(btrim(farm_name), ''), full_name) from profiles where user_id = new.farmer_id);
begin
  if tg_op = 'INSERT' then
    perform notify_admins('new_order', 'New order #' || v_no || ' was placed with ' || coalesce(v_farm, 'a farm') || '.',
                          new.order_id, null, 'order:' || new.order_id);
    return new;
  end if;
  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    perform notify_admins('order_paid', 'Payment for Order #' || v_no || ' was marked as paid.',
                          new.order_id, null, 'paid:' || new.order_id);
  end if;
  if new.order_status = 'Cancelled' and old.order_status is distinct from 'Cancelled' then
    perform notify_admins('order_cancelled', 'Order #' || v_no || ' was cancelled'
                          || case when auth.uid() = new.buyer_id then ' by the buyer'
                                  when auth.uid() = new.farmer_id then ' by the farmer' else '' end
                          || coalesce(' (reason: ' || new.cancel_reason || ')', '') || '.',
                          new.order_id, null, 'cancelled:' || new.order_id);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'notifications: one per event' as item,
       case when exists (select 1 from pg_indexes where indexname = 'notifications_event_key')
             and not exists (select 1 from pg_constraint where conname = 'notifications_one_per_event')
            then 'OK' else 'MISSING' end as result
union all
select 'orders payment review columns',
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders'
                  and column_name in ('payment_verified_by', 'payment_rejected_at', 'payment_reject_reason', 'cancel_reason')) = 4
            then 'OK' else 'MISSING' end
union all
select 'payment history table + RLS', case when (select relrowsecurity from pg_class where oid = 'public.payment_events'::regclass) then 'OK' else 'MISSING' end
union all
select 'reject_payment + cancel_order',
       case when (select count(*) from pg_proc where proname in ('reject_payment', 'cancel_order')) = 2 then 'OK' else 'MISSING' end
union all
select 'notification triggers',
       case when (select count(*) from pg_trigger where tgname in ('orders_notify_buyer', 'orders_notify_buyer_new', 'orders_notify_farmer_new',
                  'orders_notify_farmer_change', 'orders_notify_admins_reject', 'orders_payment_history', 'orders_payment_review')) = 7
            then 'OK' else 'MISSING' end;
