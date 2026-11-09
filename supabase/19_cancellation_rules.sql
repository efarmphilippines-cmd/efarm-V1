-- =====================================================================
-- eFarm 19: New cancellation rules — built but SWITCHED OFF until an admin publishes them.
-- Run AFTER 18. Safe to run more than once. Nothing is deleted.
--
-- Nothing in this file changes how orders work today. It adds:
--  * cancellation_rules (one row, active = false) and a DRAFT of the new Cancellation Policy
--    (policy_drafts, admins only). An admin reviews / edits the draft and presses
--    "Publish and turn on" (admin_activate_cancellation_rules): the draft becomes the new policy
--    version, buyers accept it at their next checkout, and the rules below start working.
--  * Rules (only while active):
--      1. Buyer "Request cancellation" for Confirmed / Ready / Out-for-delivery orders; the farmer
--         (or an admin) approves or declines with a reply.
--      2. A PAID order can only be cancelled together with a refund record (amount + reference).
--      3. GCash payment deadline: 72 hours after ordering (only for orders placed under the new
--         policy version). Reminder 24 hours before. No payment details by the deadline → cancelled
--         automatically. Never while payment details are waiting for the farmer's check. After
--         "Not verified" the buyer gets 24 more hours (or the original deadline, if later).
--      4. Admin alerts: a cancellation request or a submitted payment waiting 48 hours for the farmer,
--         and a payment still unchecked 2 days after its deadline.
--    Run hourly by pg_cron (job 'efarm-order-deadlines').
--  * Admins can turn the rules off again (admin_set_cancellation_rules(false)); the policy text stays.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. SWITCH + DRAFT POLICY
-- ---------------------------------------------------------------------
create table if not exists public.cancellation_rules (
  id                   integer primary key default 1 check (id = 1),
  active               boolean not null default false,
  from_policy_version  integer,            -- rules 3 (deadline) apply to orders accepted under this version or later
  changed_at           timestamptz,
  changed_by           uuid references public.profiles (user_id) on delete set null
);
insert into public.cancellation_rules (id) values (1) on conflict (id) do nothing;

alter table public.cancellation_rules enable row level security;
drop policy if exists "cancellation rules: everyone can read" on public.cancellation_rules;
create policy "cancellation rules: everyone can read" on public.cancellation_rules for select to anon, authenticated using (true);
revoke all on public.cancellation_rules from anon, authenticated;
grant select on public.cancellation_rules to anon, authenticated;

create table if not exists public.policy_drafts (
  content_key  text primary key references public.site_content (content_key) on delete cascade,
  body         text not null check (char_length(body) between 20 and 8000),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles (user_id) on delete set null
);
alter table public.policy_drafts enable row level security;
drop policy if exists "policy drafts: admins can read" on public.policy_drafts;
create policy "policy drafts: admins can read" on public.policy_drafts for select to authenticated using (public.is_admin());
revoke all on public.policy_drafts from anon, authenticated;
grant select on public.policy_drafts to authenticated;

-- The proposed wording (for review — NOT published by this file)
insert into public.policy_drafts (content_key, body)
values ('cancellation_policy',
'## Before the farmer confirms (Pending)
You can cancel your order yourself from My Orders or the order page. The products go back on sale.

## After the farmer confirms
Tap "Request cancellation" on the order page and tell the farmer why. The farmer approves or declines your request, and you are notified either way. If you already paid, the order is cancelled only together with a refund record: the farmer sends the money back to you and records the amount and the GCash reference on the order.

## Delivered or picked up
An order that the farmer marked as delivered or picked up can no longer be cancelled. If some products did not arrive, use "Request a Refund" on the order within 7 days.

## GCash payment deadline
Send your GCash payment details within 3 days (72 hours) after placing the order. We remind you 24 hours before the deadline. If no payment details arrive by the deadline, the order is cancelled automatically and the products go back on sale.
An order is never cancelled automatically while the farmer is checking the payment details you sent. If the farmer marks your payment "Not verified", you have 24 more hours to send corrected details (or until the original deadline, if that is later).
Cash on pick-up and cash on delivery orders are not cancelled automatically.

## The farmer may cancel
The farmer may cancel an order before it is delivered or picked up, for example if the product is no longer available. You are notified with the reason. If you already paid, the farmer must record the refund when cancelling.

## Payments and refunds
eFarm does not hold or process money. GCash payments go directly to the farmer, and refunds come directly from the farmer. eFarm admins follow up when a cancellation request or a payment check waits more than 48 hours. If there is a problem, use Report a problem and eFarm will help.')
on conflict (content_key) do nothing;

create or replace function public.cancellation_rules_active()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce((select active from cancellation_rules where id = 1), false); $$;
grant execute on function public.cancellation_rules_active() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. ORDER COLUMNS (written only by eFarm functions)
-- ---------------------------------------------------------------------
alter table public.orders add column if not exists payment_due_at      timestamptz;
alter table public.orders add column if not exists payment_reminded_at timestamptz;
alter table public.orders add column if not exists auto_cancelled      boolean not null default false;
alter table public.orders add column if not exists refund_amount       numeric(12, 2) check (refund_amount is null or refund_amount >= 0);
alter table public.orders add column if not exists refund_reference    text check (refund_reference is null or char_length(refund_reference) <= 60);
alter table public.orders add column if not exists refund_recorded_at  timestamptz;
alter table public.orders add column if not exists refund_recorded_by  uuid references public.profiles (user_id) on delete set null;

create or replace function public.orders_cancellation_rules()
returns trigger
language plpgsql set search_path = public
as $$
declare
  v_rules cancellation_rules%rowtype;
begin
  if tg_op = 'UPDATE' and current_user in ('authenticated', 'anon') then
    new.payment_due_at := old.payment_due_at;
    new.payment_reminded_at := old.payment_reminded_at;
    new.auto_cancelled := old.auto_cancelled;
    new.refund_amount := old.refund_amount;
    new.refund_reference := old.refund_reference;
    new.refund_recorded_at := old.refund_recorded_at;
    new.refund_recorded_by := old.refund_recorded_by;
  end if;
  select * into v_rules from cancellation_rules where id = 1;
  if not coalesce(v_rules.active, false) then
    return new;
  end if;

  -- GCash deadline: only for orders accepted under the new policy version
  if new.payment_method = 'GCash' and new.payment_due_at is null and new.payment_status = 'Unpaid'
     and new.policy_version is not null and new.policy_version >= coalesce(v_rules.from_policy_version, 2147483647)
     and new.order_status in ('Pending', 'Confirmed', 'Ready', 'OutForDelivery') then
    new.payment_due_at := new.order_date + interval '72 hours';
  end if;
  -- "Not verified": 24 more hours to send corrected details
  if tg_op = 'UPDATE' and new.payment_due_at is not null and new.payment_rejected_at is not null
     and new.payment_rejected_at is distinct from old.payment_rejected_at then
    new.payment_due_at := greatest(new.payment_due_at, new.payment_rejected_at + interval '24 hours');
  end if;

  -- A paid order is cancelled only together with a refund record
  if tg_op = 'UPDATE' and new.order_status = 'Cancelled' and old.order_status <> 'Cancelled'
     and old.payment_status = 'Paid' and new.refund_reference is null then
    raise exception 'This order is already paid. Cancel it with a refund record (amount and reference of the money returned to the buyer).';
  end if;
  return new;
end;
$$;

revoke execute on function public.orders_cancellation_rules() from public, anon, authenticated;
drop trigger if exists orders_cancellation_rules on public.orders;
create trigger orders_cancellation_rules
  before insert or update on public.orders
  for each row execute function public.orders_cancellation_rules();

-- ---------------------------------------------------------------------
-- 3. CANCEL A PAID ORDER WITH A REFUND RECORD (farmer of the order or admin)
-- ---------------------------------------------------------------------
create or replace function public.cancel_with_refund(p_order_id bigint, p_reason text, p_refund_amount numeric, p_refund_reference text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_o      orders%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_ref    text := nullif(btrim(coalesce(p_refund_reference, '')), '');
begin
  select * into v_o from orders where order_id = p_order_id and (farmer_id = auth.uid() or public.is_admin()) for update;
  if not found then
    raise exception 'Order not found.';
  end if;
  if v_o.payment_status <> 'Paid' then
    raise exception 'This order is not paid. Cancel it normally.';
  end if;
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'Give the buyer a reason (up to 300 characters).';
  end if;
  if p_refund_amount is null or p_refund_amount <= 0 or p_refund_amount > v_o.total_amount then
    raise exception 'The refunded amount must be more than ₱0 and at most the order total.';
  end if;
  if v_ref is null or char_length(v_ref) < 3 or char_length(v_ref) > 60 then
    raise exception 'Add the refund reference (e.g. the GCash reference, or "cash returned on 12 Nov").';
  end if;
  update orders
  set cancel_reason = v_reason, refund_amount = p_refund_amount, refund_reference = v_ref,
      refund_recorded_at = now(), refund_recorded_by = auth.uid()
  where order_id = p_order_id;
  perform public.update_order_status(p_order_id, 'Cancelled');
  perform add_notification(v_o.buyer_id, p_order_id, 'refund_recorded',
    'A refund of ₱' || to_char(p_refund_amount, 'FM999,999,990.00') || ' for Order #' || public.order_no(p_order_id)
    || ' was recorded (reference ' || v_ref || '). Check your GCash or contact the farm if you did not receive it.',
    'refund_recorded:' || p_order_id, '/orders/view?id=' || p_order_id);
end;
$$;

revoke execute on function public.cancel_with_refund(bigint, text, numeric, text) from public, anon;
grant execute on function public.cancel_with_refund(bigint, text, numeric, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. CANCELLATION REQUESTS (buyer asks; farmer or admin decides)
-- ---------------------------------------------------------------------
create table if not exists public.cancellation_requests (
  request_id   bigint generated always as identity primary key,
  order_id     bigint not null references public.orders (order_id) on delete cascade,
  buyer_id     uuid not null references public.profiles (user_id) on delete cascade,
  farmer_id    uuid not null references public.profiles (user_id) on delete cascade,
  reason       text not null check (char_length(reason) between 5 and 300),
  status       text not null default 'Pending' check (status in ('Pending', 'Approved', 'Declined')),
  reply        text check (reply is null or char_length(reply) <= 300),
  decided_by   uuid references public.profiles (user_id) on delete set null,
  decided_at   timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists cancellation_requests_one_pending on public.cancellation_requests (order_id) where status = 'Pending';

alter table public.cancellation_requests enable row level security;
drop policy if exists "cancellation requests: buyer, farmer or admin" on public.cancellation_requests;
create policy "cancellation requests: buyer, farmer or admin" on public.cancellation_requests for select to authenticated
  using (buyer_id = auth.uid() or farmer_id = auth.uid() or public.is_admin());
revoke all on public.cancellation_requests from anon, authenticated;
grant select on public.cancellation_requests to authenticated;

create or replace function public.request_cancellation(p_order_id bigint, p_reason text)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_o      orders%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_id     bigint;
  v_name   text := (select full_name from profiles where user_id = auth.uid());
begin
  if not public.cancellation_rules_active() then
    raise exception 'Cancellation requests are not available yet.';
  end if;
  select * into v_o from orders where order_id = p_order_id and buyer_id = auth.uid();
  if not found then
    raise exception 'Order not found.';
  end if;
  if v_o.order_status = 'Pending' then
    raise exception 'This order is still Pending: you can cancel it yourself.';
  end if;
  if v_o.order_status not in ('Confirmed', 'Ready', 'OutForDelivery') then
    raise exception 'This order can no longer be cancelled.';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 300 then
    raise exception 'Tell the farmer why (5 to 300 characters).';
  end if;
  if exists (select 1 from cancellation_requests where order_id = p_order_id and status = 'Pending') then
    raise exception 'You already asked to cancel this order. Please wait for the farmer.';
  end if;
  insert into cancellation_requests (order_id, buyer_id, farmer_id, reason)
  values (p_order_id, auth.uid(), v_o.farmer_id, v_reason) returning request_id into v_id;
  perform add_notification(v_o.farmer_id, p_order_id, 'cancel_request',
    coalesce(v_name, 'The buyer') || ' asked to cancel Order #' || public.order_no(p_order_id) || ': "' || left(v_reason, 120) || '". Please approve or decline.',
    'cancel_request:' || v_id, '/farmer/orders/view?id=' || p_order_id);
  return v_id;
end;
$$;

revoke execute on function public.request_cancellation(bigint, text) from public, anon;
grant execute on function public.request_cancellation(bigint, text) to authenticated;

create or replace function public.decide_cancellation(p_request_id bigint, p_approve boolean, p_reply text default null,
                                                      p_refund_amount numeric default null, p_refund_reference text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r     cancellation_requests%rowtype;
  v_o     orders%rowtype;
  v_reply text := nullif(btrim(coalesce(p_reply, '')), '');
begin
  select * into v_r from cancellation_requests where request_id = p_request_id for update;
  if not found or not (v_r.farmer_id = auth.uid() or public.is_admin()) then
    raise exception 'Request not found.';
  end if;
  if v_r.status <> 'Pending' then
    raise exception 'This request was already answered.';
  end if;
  if v_reply is not null and char_length(v_reply) > 300 then
    raise exception 'The reply can be at most 300 characters.';
  end if;
  select * into v_o from orders where order_id = v_r.order_id;

  if p_approve then
    if v_o.order_status not in ('Confirmed', 'Ready', 'OutForDelivery', 'Pending') then
      raise exception 'This order can no longer be cancelled.';
    end if;
    update cancellation_requests set status = 'Approved', reply = v_reply, decided_by = auth.uid(), decided_at = now() where request_id = p_request_id;
    if v_o.payment_status = 'Paid' then
      perform public.cancel_with_refund(v_o.order_id, 'Cancelled at your request: ' || left(v_r.reason, 260), p_refund_amount, p_refund_reference);
    else
      perform public.cancel_order(v_o.order_id, 'Cancelled at your request: ' || left(v_r.reason, 260));
    end if;
  else
    if v_reply is null then
      raise exception 'Tell the buyer why the request is declined.';
    end if;
    update cancellation_requests set status = 'Declined', reply = v_reply, decided_by = auth.uid(), decided_at = now() where request_id = p_request_id;
  end if;

  perform add_notification(v_r.buyer_id, v_r.order_id, 'cancel_request_decided',
    case when p_approve then 'Your request to cancel Order #' || public.order_no(v_r.order_id) || ' was approved. The order is cancelled.'
         else 'Your request to cancel Order #' || public.order_no(v_r.order_id) || ' was declined: ' || left(v_reply, 200) end,
    'cancel_request_decided:' || p_request_id, '/orders/view?id=' || v_r.order_id);
end;
$$;

revoke execute on function public.decide_cancellation(bigint, boolean, text, numeric, text) from public, anon;
grant execute on function public.decide_cancellation(bigint, boolean, text, numeric, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. NOTIFICATION KINDS + AUDIT ACTIONS (lists repeat every earlier kind)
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
                  'refund_request', 'refund_update',                                       -- 18
                  'cancel_request', 'cancel_request_decided', 'refund_recorded', 'payment_reminder')); -- 19

alter table public.admin_notifications drop constraint if exists admin_notifications_kind_check;
alter table public.admin_notifications add constraint admin_notifications_kind_check
  check (kind in ('new_consumer', 'new_farmer', 'new_order', 'order_paid', 'order_cancelled',  -- 10
                  'payment_rejected',                                                           -- 12
                  'verification_submitted', 'farmer_reviewed',                                  -- 13
                  'report_submitted',                                                           -- 15
                  'low_review',                                                                 -- 17
                  'refund_submitted', 'refund_farmer_response',                                 -- 18
                  'cancel_request_waiting', 'payment_check_waiting', 'payment_overdue'));        -- 19

alter table public.admin_audit_log drop constraint if exists admin_audit_log_action_check;
alter table public.admin_audit_log add constraint admin_audit_log_action_check
  check (action in ('deactivated', 'reactivated', 'deleted', 'anonymized',   -- 10
                    'farmer_approved', 'farmer_rejected', 'viewed_id',       -- 13
                    'review_hidden', 'review_shown',                         -- 17
                    'rules_on', 'rules_off'));                               -- 19

-- ---------------------------------------------------------------------
-- 6. ADMIN: edit the draft, publish it and switch the rules on / off
-- ---------------------------------------------------------------------
create or replace function public.admin_save_policy_draft(p_body text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only an eFarm admin can change this text.'; end if;
  if p_body is null or char_length(btrim(p_body)) < 20 or char_length(p_body) > 8000 then
    raise exception 'The text must be between 20 and 8000 characters.';
  end if;
  insert into policy_drafts (content_key, body, updated_at, updated_by) values ('cancellation_policy', btrim(p_body), now(), auth.uid())
  on conflict (content_key) do update set body = excluded.body, updated_at = now(), updated_by = auth.uid();
end;
$$;
revoke execute on function public.admin_save_policy_draft(text) from public, anon;
grant execute on function public.admin_save_policy_draft(text) to authenticated;

create or replace function public.admin_activate_cancellation_rules()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_body    text := (select body from policy_drafts where content_key = 'cancellation_policy');
  v_version integer;
  v_me      uuid := auth.uid();
begin
  if not public.is_admin() then raise exception 'Only an eFarm admin can publish the policy.'; end if;
  if v_body is null then raise exception 'There is no draft to publish.'; end if;
  update site_content set body = v_body, version = version + 1, updated_at = now(), updated_by = v_me
  where content_key = 'cancellation_policy' returning version into v_version;
  update cancellation_rules set active = true, from_policy_version = v_version, changed_at = now(), changed_by = v_me where id = 1;
  delete from policy_drafts where content_key = 'cancellation_policy';
  insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name, reason)
  values (v_me, (select full_name from profiles where user_id = v_me), 'rules_on', v_me, 'admin', 'Cancellation Policy',
          'Published version ' || v_version || ' and turned on the new cancellation rules');
  return v_version;
end;
$$;
revoke execute on function public.admin_activate_cancellation_rules() from public, anon;
grant execute on function public.admin_activate_cancellation_rules() to authenticated;

-- Turn the rules off again (or back on with the current policy). The policy text is not changed.
create or replace function public.admin_set_cancellation_rules(p_active boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if not public.is_admin() then raise exception 'Only an eFarm admin can change this.'; end if;
  if p_active and (select from_policy_version from cancellation_rules where id = 1) is null then
    raise exception 'Publish the new policy first.';
  end if;
  update cancellation_rules set active = p_active, changed_at = now(), changed_by = v_me where id = 1;
  insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name, reason)
  values (v_me, (select full_name from profiles where user_id = v_me), case when p_active then 'rules_on' else 'rules_off' end,
          v_me, 'admin', 'Cancellation Policy', case when p_active then 'Turned the cancellation rules back on' else 'Turned the cancellation rules off' end);
end;
$$;
revoke execute on function public.admin_set_cancellation_rules(boolean) from public, anon;
grant execute on function public.admin_set_cancellation_rules(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 7. HOURLY JOB: reminders, automatic cancellation, admin alerts (does nothing while switched off)
-- ---------------------------------------------------------------------
create or replace function public.run_order_deadlines()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_o        record;
  v_cancelled integer := 0;
  v_waiting  boolean;
begin
  if not public.cancellation_rules_active() then
    return 0;
  end if;

  for v_o in
    select * from orders
    where payment_method = 'GCash' and payment_status = 'Unpaid' and payment_due_at is not null
      and order_status in ('Pending', 'Confirmed', 'Ready', 'OutForDelivery')
    for update
  loop
    -- payment details waiting for the farmer's check: never cancelled automatically
    v_waiting := v_o.gcash_reference is not null and v_o.payment_rejected_at is null;

    if not v_waiting and v_o.payment_due_at <= now() then
      update products p set stock = p.stock + i.quantity
      from order_items i where i.order_id = v_o.order_id and i.product_id = p.product_id;
      update orders
      set order_status = 'Cancelled', auto_cancelled = true,
          cancel_reason = 'No GCash payment details were received by the deadline (cancelled automatically).'
      where order_id = v_o.order_id;
      v_cancelled := v_cancelled + 1;
    elsif not v_waiting and v_o.payment_reminded_at is null and v_o.payment_due_at - interval '24 hours' <= now() then
      update orders set payment_reminded_at = now() where order_id = v_o.order_id;
      perform add_notification(v_o.buyer_id, v_o.order_id, 'payment_reminder',
        'Reminder: send your GCash payment details for Order #' || public.order_no(v_o.order_id) || ' before '
        || to_char(v_o.payment_due_at at time zone 'Asia/Manila', 'Mon FMDD, FMHH12:MI AM') || ', or the order is cancelled automatically.',
        'payment_reminder:' || v_o.order_id || ':' || (extract(epoch from v_o.payment_due_at))::bigint, '/orders/view?id=' || v_o.order_id);
    elsif v_waiting and v_o.payment_due_at + interval '2 days' <= now() then
      perform notify_admins('payment_overdue',
        'The GCash payment for Order #' || public.order_no(v_o.order_id) || ' is still not checked by the farmer, 2 days after its deadline.',
        v_o.order_id, v_o.farmer_id, 'payment_overdue:' || v_o.order_id);
    end if;

    if v_waiting and v_o.payment_submitted_at is not null and v_o.payment_submitted_at + interval '48 hours' <= now() then
      perform notify_admins('payment_check_waiting',
        'The farmer has not checked the GCash payment for Order #' || public.order_no(v_o.order_id) || ' for 48 hours.',
        v_o.order_id, v_o.farmer_id, 'payment_check_waiting:' || v_o.order_id || ':' || (extract(epoch from v_o.payment_submitted_at))::bigint);
    end if;
  end loop;

  -- cancellation requests waiting 48 hours for the farmer
  perform notify_admins('cancel_request_waiting',
    'A request to cancel Order #' || public.order_no(r.order_id) || ' has waited 48 hours for the farmer.',
    r.order_id, r.farmer_id, 'cancel_request_waiting:' || r.request_id)
  from cancellation_requests r
  where r.status = 'Pending' and r.created_at + interval '48 hours' <= now();

  return v_cancelled;
end;
$$;

revoke execute on function public.run_order_deadlines() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'efarm-order-deadlines';
    perform cron.schedule('efarm-order-deadlines', '23 * * * *', 'select public.run_order_deadlines()');
  else
    raise notice 'pg_cron is not enabled: enable it, then run this file again to schedule the hourly deadline job.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. CHECK: every line should say OK (the rules line says OFF until an admin publishes them)
-- ---------------------------------------------------------------------
select 'cancellation requests + RLS' as item,
       case when (select relrowsecurity from pg_class where oid = 'public.cancellation_requests'::regclass) then 'OK' else 'MISSING' end as status
union all
select 'functions',
       case when to_regprocedure('public.request_cancellation(bigint,text)') is not null
                 and to_regprocedure('public.decide_cancellation(bigint,boolean,text,numeric,text)') is not null
                 and to_regprocedure('public.cancel_with_refund(bigint,text,numeric,text)') is not null
                 and to_regprocedure('public.run_order_deadlines()') is not null then 'OK' else 'MISSING' end
union all
select 'draft policy saved for review',
       case when exists (select 1 from policy_drafts where content_key = 'cancellation_policy')
              or (select from_policy_version from cancellation_rules where id = 1) is not null then 'OK' else 'MISSING' end
union all
select 'hourly job',
       case when exists (select 1 from pg_extension where extname = 'pg_cron') then 'OK' else 'ENABLE PG_CRON' end
union all
select 'new rules', case when public.cancellation_rules_active() then 'ON' else 'OFF (waiting for approval)' end;
