-- =====================================================================
-- eFarm 16: order tracking, handover proof and "Confirm Order Received".
-- Run AFTER 15. Safe to run more than once. Nothing is deleted.
-- Approved 5 Nov 2026 (audit decisions C1, C2).
--
-- New order flow (payment stays a separate track, as before):
--   Door-to-door: Pending → Confirmed → OutForDelivery → HandedOver → Completed
--   Pick-up:      Pending → Confirmed → Ready          → HandedOver → Completed
--   (a farmer may also go Confirmed → HandedOver directly)
--  * HandedOver = "Delivered" / "Picked up". Recorded by the farmer (or an admin), with WHO and WHEN.
--  * Completed  = the BUYER clicked "Confirm Order Received" (received_at), or — decision C1 —
--    automatically 7 days after handover when no "I did not receive this order" case is open
--    (auto_completed = true; the buyer did not confirm, so no review is possible later).
--  * Farmers can no longer jump straight to Completed. Orders that are already Completed stay as they are.
--  * The farmer's payment notification now includes the buyer's name.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. STATUSES + TIMES
-- ---------------------------------------------------------------------
alter table public.orders drop constraint if exists orders_order_status_check;
alter table public.orders add constraint orders_order_status_check
  check (order_status in ('Pending', 'Confirmed', 'Ready', 'OutForDelivery', 'HandedOver', 'Completed', 'Cancelled'));

alter table public.orders add column if not exists out_for_delivery_at timestamptz;
alter table public.orders add column if not exists handed_over_at      timestamptz;
alter table public.orders add column if not exists handed_over_by      uuid references public.profiles (user_id) on delete set null;
alter table public.orders add column if not exists received_at         timestamptz;
alter table public.orders add column if not exists auto_completed      boolean not null default false;

comment on column public.orders.handed_over_by is 'Farmer or admin who recorded the delivery / pick-up. Set by the database only.';
comment on column public.orders.received_at    is 'When the buyer confirmed receiving the order. Empty when it was completed automatically.';

-- Database-only times (website users only have SELECT on orders; this also covers trusted functions)
create or replace function public.orders_tracking_times()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.out_for_delivery_at := old.out_for_delivery_at;
    new.handed_over_at := old.handed_over_at;
    new.handed_over_by := old.handed_over_by;
    new.received_at := old.received_at;
    new.auto_completed := old.auto_completed;
  end if;
  if new.order_status is distinct from old.order_status then
    if new.order_status = 'OutForDelivery' then
      new.out_for_delivery_at := now();
    elsif new.order_status = 'HandedOver' then
      new.handed_over_at := now();
      new.handed_over_by := auth.uid();
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.orders_tracking_times() from public, anon, authenticated;

drop trigger if exists orders_tracking_times on public.orders;
create trigger orders_tracking_times
  before update on public.orders
  for each row execute function public.orders_tracking_times();

-- ---------------------------------------------------------------------
-- 2. WHO MAY MOVE AN ORDER WHERE (replaces 14)
-- ---------------------------------------------------------------------
create or replace function public.update_order_status(p_order_id bigint, p_status text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_order   orders;
  v_me      uuid := auth.uid();
  v_admin   boolean := public.is_admin();
  v_pickup  boolean;
  v_allowed boolean := false;
begin
  select * into v_order from orders where order_id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;
  v_pickup := v_order.delivery_option = 'Pickup';

  if v_order.farmer_id = v_me or v_admin then
    v_allowed := (v_order.order_status = 'Pending'        and p_status in ('Confirmed', 'Cancelled'))
              or (v_order.order_status = 'Confirmed'      and p_status in ('HandedOver', 'Cancelled'))
              or (v_order.order_status = 'Confirmed'      and p_status = 'Ready' and v_pickup)
              or (v_order.order_status = 'Confirmed'      and p_status = 'OutForDelivery' and not v_pickup)
              or (v_order.order_status = 'Ready'          and p_status in ('HandedOver', 'Cancelled'))
              or (v_order.order_status = 'OutForDelivery' and p_status in ('HandedOver', 'Cancelled'))
              -- an admin may close a handed-over order (e.g. after a case is resolved)
              or (v_admin and v_order.order_status = 'HandedOver' and p_status = 'Completed');
  elsif v_order.buyer_id = v_me then
    v_allowed := v_order.order_status = 'Pending' and p_status = 'Cancelled';
  else
    raise exception 'Order not found.';
  end if;

  if not v_allowed then
    if p_status = 'Ready' and not v_pickup then
      raise exception 'Only pick-up orders can be marked ready for pick-up.';
    elsif p_status = 'OutForDelivery' and v_pickup then
      raise exception 'Pick-up orders are not delivered. Mark it ready for pick-up instead.';
    elsif p_status = 'Completed' and v_order.order_status <> 'Completed' then
      raise exception 'Mark the order as delivered / picked up. It is completed when the buyer confirms receiving it.';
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

-- Buyer: "Confirm Order Received"
create or replace function public.confirm_received(p_order_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update orders
  set order_status = 'Completed', received_at = now(), auto_completed = false
  where order_id = p_order_id and buyer_id = auth.uid() and order_status = 'HandedOver';
  if not found then
    raise exception 'You can confirm receipt only after the farmer marks your order as delivered or picked up.';
  end if;
end;
$$;

revoke execute on function public.confirm_received(bigint) from public, anon;
grant execute on function public.confirm_received(bigint) to authenticated;

-- Decision C1: complete automatically 7 days after handover when no "not received" case is open.
-- (Phase E adds those cases; until then every report about the order that is still open blocks it.)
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
                    where r.order_id = o.order_id and r.status in ('Pending', 'Under Review'));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.auto_complete_handed_over() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. NOTIFICATIONS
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
                  'order_out_for_delivery', 'order_handed_over', 'order_received'));       -- 16

-- Buyer: out for delivery, delivered / picked up (please confirm), completed automatically
create or replace function public.notify_buyer_on_tracking()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no   text := public.order_no(new.order_id);
  v_farm text := (select coalesce(nullif(btrim(farm_name), ''), full_name) from profiles where user_id = new.farmer_id);
begin
  if new.order_status = 'OutForDelivery' and old.order_status is distinct from 'OutForDelivery' then
    perform add_notification(new.buyer_id, new.order_id, 'order_out_for_delivery',
      'Your order #' || v_no || ' is out for delivery from ' || coalesce(v_farm, 'the farm') || '.',
      'order_out_for_delivery:' || new.order_id);
  elsif new.order_status = 'HandedOver' and old.order_status is distinct from 'HandedOver' then
    perform add_notification(new.buyer_id, new.order_id, 'order_handed_over',
      'Your order #' || v_no || ' was marked as ' || case when new.delivery_option = 'Pickup' then 'picked up' else 'delivered' end
      || '. Please open the order and tap "Confirm Order Received". If you did not receive it, tell us there.',
      'order_handed_over:' || new.order_id);
  end if;
  return new;
end;
$$;

revoke execute on function public.notify_buyer_on_tracking() from public, anon, authenticated;

drop trigger if exists orders_notify_buyer_tracking on public.orders;
create trigger orders_notify_buyer_tracking
  after update of order_status on public.orders
  for each row execute function public.notify_buyer_on_tracking();

-- The 12 buyer function: "completed" is only sent when eFarm completed it automatically
-- (a buyer who confirmed it themselves needs no message). Everything else is unchanged.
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

  if new.payment_submitted_at is distinct from old.payment_submitted_at and new.payment_submitted_at is not null then
    v_tag := (extract(epoch from new.payment_submitted_at) * 1000000)::bigint::text;
    perform add_notification(new.buyer_id, new.order_id, 'payment_submitted',
      'Your GCash payment details for Order #' || v_no || ' (reference ' || coalesce(new.gcash_reference, '—')
      || ') were sent. The farmer will check them before marking the order as paid.',
      'payment_submitted:' || new.order_id || ':' || v_tag);
  end if;

  if new.payment_rejected_at is distinct from old.payment_rejected_at and new.payment_rejected_at is not null then
    v_tag := (extract(epoch from new.payment_rejected_at) * 1000000)::bigint::text;
    perform add_notification(new.buyer_id, new.order_id, 'payment_rejected',
      'Your payment for Order #' || v_no || ' could not be verified: ' || coalesce(new.payment_reject_reason, 'please check your details')
      || '. Please check and send your payment details again.',
      'payment_rejected:' || new.order_id || ':' || v_tag);
  end if;

  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    perform add_notification(new.buyer_id, new.order_id, 'payment_paid',
      'Your payment for Order #' || v_no || ' has been verified and marked as paid.', 'payment_paid:' || new.order_id || ':' || new.buyer_id);
  elsif new.payment_status = 'Unpaid' and old.payment_status = 'Paid' then
    perform add_notification(new.buyer_id, new.order_id, 'payment_undone',
      'The payment for Order #' || v_no || ' was changed back to Unpaid. The farmer will contact you if anything is needed.',
      'payment_undone:' || new.order_id || ':' || (extract(epoch from now()) * 1000000)::bigint);
  end if;

  if new.order_status is distinct from old.order_status then
    if new.order_status = 'Confirmed' and old.order_status = 'Pending' then
      perform add_notification(new.buyer_id, new.order_id, 'order_confirmed',
        'Your order #' || v_no || ' has been confirmed. ' || coalesce(v_farm, 'The farm') || ' is preparing it.',
        'order_confirmed:' || new.order_id || ':' || new.buyer_id);
    elsif new.order_status = 'Completed' and (v_me is null or v_me <> new.buyer_id) then
      perform add_notification(new.buyer_id, new.order_id, 'order_completed',
        case when new.auto_completed
             then 'Your order #' || v_no || ' was completed automatically 7 days after it was handed over.'
             else 'Your order #' || v_no || ' was marked as completed. Thank you for buying from ' || coalesce(v_farm, 'the farm') || '!' end,
        'order_completed:' || new.order_id);
    elsif new.order_status = 'Cancelled' and (v_me is null or v_me <> new.buyer_id) then
      perform add_notification(new.buyer_id, new.order_id, 'buyer_order_cancelled',
        'Your order #' || v_no || ' was cancelled by '
        || case when v_me = new.farmer_id then 'the farmer' when v_me is null then 'eFarm (automatic)' else 'eFarm' end
        || coalesce('. Reason: ' || new.cancel_reason, '') || '.',
        'buyer_order_cancelled:' || new.order_id);
    end if;
  end if;
  return new;
end;
$$;

-- FARMER: buyer's name in payment messages; "buyer confirmed receipt"
create or replace function public.notify_farmer_on_order()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no    text := public.order_no(new.order_id);
  v_me    uuid := auth.uid();
  v_buyer text := coalesce(nullif(btrim(new.contact_name), ''), (select full_name from profiles where user_id = new.buyer_id), 'The buyer');
begin
  if v_me is not null and v_me = new.farmer_id then
    return new;
  end if;

  if tg_op = 'INSERT' then
    perform add_notification(new.farmer_id, new.order_id, 'new_order',
      'You received a new order from ' || v_buyer || '. Order #' || v_no || ' is waiting for your review.', 'new_order:' || new.order_id || ':' || new.farmer_id);
    return new;
  end if;

  if new.payment_submitted_at is distinct from old.payment_submitted_at and new.payment_submitted_at is not null then
    if old.payment_submitted_at is null and old.gcash_reference is null then
      perform add_notification(new.farmer_id, new.order_id, 'gcash_reference',
        v_buyer || ' submitted payment for Order #' || v_no || ': GCash reference ' || coalesce(new.gcash_reference, '—')
        || case when new.receipt_path is not null then ', receipt photo attached' else ', no receipt photo' end
        || '. Please review the reference in your GCash app before confirming the payment.',
        'gcash_reference:' || new.order_id || ':' || new.farmer_id);
    else
      perform add_notification(new.farmer_id, new.order_id, 'payment_updated',
        v_buyer || ' updated the payment details for Order #' || v_no || ' (reference ' || coalesce(new.gcash_reference, '—')
        || case when new.receipt_path is not null then ', receipt photo attached' else '' end
        || '). Please review it in your GCash app before confirming the payment.',
        'payment_updated:' || new.order_id || ':' || (extract(epoch from new.payment_submitted_at) * 1000000)::bigint);
    end if;
  end if;

  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    perform add_notification(new.farmer_id, new.order_id, 'farmer_payment_paid',
      'Payment for Order #' || v_no || ' has been marked as paid.', 'farmer_payment_paid:' || new.order_id || ':' || new.farmer_id);
  end if;

  if new.order_status = 'Completed' and old.order_status = 'HandedOver' and not new.auto_completed then
    perform add_notification(new.farmer_id, new.order_id, 'order_received',
      v_buyer || ' confirmed receiving Order #' || v_no || '. The order is completed.', 'order_received:' || new.order_id);
  end if;

  if new.order_status = 'Cancelled' and old.order_status is distinct from 'Cancelled' then
    perform add_notification(new.farmer_id, new.order_id, 'order_cancelled',
      case when v_me = new.buyer_id then 'Order #' || v_no || ' has been cancelled by the buyer. The stock was put back.'
           when v_me is null then 'Order #' || v_no || ' was cancelled automatically by eFarm. The stock was put back.'
           else 'Order #' || v_no || ' has been cancelled. The stock was put back.' end
      || coalesce(' Reason: ' || new.cancel_reason, ''),
      'order_cancelled:' || new.order_id || ':' || new.farmer_id);
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. SCHEDULE (needs the pg_cron extension: Database › Extensions › pg_cron › Enable)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('efarm-auto-complete', '17 * * * *', 'select public.auto_complete_handed_over()');
  else
    raise notice 'pg_cron is not enabled yet: enable it, then run this file again to schedule the 7-day auto-complete.';
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 5. CHECK: every line should say OK (the schedule line says ENABLE PG_CRON until pg_cron is on)
-- ---------------------------------------------------------------------
select 'new statuses' as item,
       case when pg_get_constraintdef((select oid from pg_constraint where conname = 'orders_order_status_check')) like '%HandedOver%' then 'OK' else 'MISSING' end as result
union all
select 'tracking columns',
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders'
                  and column_name in ('out_for_delivery_at', 'handed_over_at', 'handed_over_by', 'received_at', 'auto_completed')) = 5 then 'OK' else 'MISSING' end
union all
select 'confirm_received + auto-complete',
       case when (select count(*) from pg_proc where proname in ('confirm_received', 'auto_complete_handed_over')) = 2 then 'OK' else 'MISSING' end
union all
select 'auto-complete schedule',
       case when exists (select 1 from pg_extension where extname = 'pg_cron') then 'OK' else 'ENABLE PG_CRON' end;
