-- =====================================================================
-- eFarm 20: ORDER EMAILS (outbox)                        run after 19
-- =====================================================================
-- Four emails, sent from the eFarm Gmail account by the Vercel function
-- api/send-emails.js:
--   order_confirmed   buyer   the order moves from Pending to Confirmed
--   order_completed   buyer   the order moves into Completed
--   refund_processed  buyer   a refund is RECORDED as done: a refund request
--                             marked Resolved with an amount above P0 and a
--                             reference, or a refund recorded on a cancelled order
--   new_order         farmer  a new order is created (each order belongs to one
--                             farmer, so each farmer gets only their own items)
--
-- How it works
--  * Database triggers put one row per email in public.email_outbox. Every row
--    has a unique event key (for example "order_confirmed:12"), so the same email
--    can never be queued twice, and saving the same status again queues nothing.
--    A failed checkout rolls back, so nothing is queued for it.
--  * Only the Vercel function can take emails from the outbox. It proves itself
--    with a long secret that YOU create and save in two places: Vercel
--    (EMAIL_JOB_SECRET) and here (private.set_email_settings, see INSTALL-v36).
--    Only a hash of it is stored. Website users cannot read the outbox, except
--    admins (to see failed emails and retry them).
--  * The recipient's address and the order details are read when the email is
--    sent, from the REGISTERED email in profiles.
--  * A failed email is marked "failed" and tried again automatically up to 5 times.
--    It never changes the order or the refund.
--  * pg_net calls the Vercel function right after a new email is queued, and
--    pg_cron checks every 10 minutes for retries.
--  * The existing in-app notifications and the e-receipt email are not changed.
--
-- Safe to run more than once. Changes nothing in existing tables.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PRIVATE SETTINGS (schema "private" is not reachable from the website API)
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema private from anon, authenticated';
  end if;
end;
$$;

create table if not exists private.email_settings (
  id           boolean primary key default true check (id),
  secret_hash  text,
  site_url     text not null default 'https://efarm-v1.vercel.app',
  updated_at   timestamptz not null default now()
);
insert into private.email_settings (id) values (true) on conflict (id) do nothing;

-- Run once in the SQL editor (see INSTALL-v36). Only the database owner can run it.
create or replace function private.set_email_settings(p_secret text, p_site_url text default null)
returns text
language plpgsql set search_path = public, private
as $$
begin
  if p_secret is null or char_length(p_secret) < 32 then
    raise exception 'Use a secret of at least 32 characters (the same value as EMAIL_JOB_SECRET in Vercel).';
  end if;
  if p_site_url is not null and p_site_url !~ '^https://[^/\s]+$' then
    raise exception 'The site address must look like https://efarm-v1.vercel.app (no slash at the end).';
  end if;
  update private.email_settings
  set secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex'),
      site_url = coalesce(p_site_url, site_url),
      updated_at = now()
  where id;
  return 'Saved. Emails will be sent through ' || (select site_url from private.email_settings where id) || '/api/send-emails';
end;
$$;
revoke execute on function private.set_email_settings(text, text) from public;

create or replace function private.email_secret_ok(p_secret text)
returns boolean
language sql stable set search_path = public, private
as $$
  select coalesce((select secret_hash is not null
                          and p_secret is not null
                          and secret_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
                   from private.email_settings where id), false);
$$;
revoke execute on function private.email_secret_ok(text) from public;


-- ---------------------------------------------------------------------
-- 2. THE OUTBOX
-- ---------------------------------------------------------------------
create table if not exists public.email_outbox (
  email_id        bigint generated always as identity primary key,
  kind            text not null check (kind in ('order_confirmed', 'order_completed', 'refund_processed', 'new_order')),
  event_key       text not null unique,
  order_id        bigint references public.orders (order_id) on delete cascade,
  refund_id       bigint references public.refund_requests (refund_id) on delete set null,
  recipient_id    uuid references public.profiles (user_id) on delete set null,
  recipient_role  text not null check (recipient_role in ('buyer', 'farmer')),
  status          text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts        integer not null default 0,
  last_error      text check (last_error is null or char_length(last_error) <= 300),
  sent_to         text,
  event_at        timestamptz not null default now(),
  claimed_at      timestamptz,
  sent_at         timestamptz,
  created_at      timestamptz not null default now()
);

comment on table public.email_outbox is 'Order emails waiting to be sent / sent / failed. Filled by triggers only; read by admins; sent by api/send-emails.js.';

create index if not exists email_outbox_due_idx on public.email_outbox (status, email_id) where status in ('pending', 'sending', 'failed');
create index if not exists email_outbox_order_idx on public.email_outbox (order_id);

alter table public.email_outbox enable row level security;
drop policy if exists "admins read emails" on public.email_outbox;
create policy "admins read emails" on public.email_outbox for select to authenticated using (public.is_admin());
-- no insert / update / delete policies: only the functions below change rows
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.email_outbox from anon';
    execute 'revoke insert, update, delete, truncate on public.email_outbox from authenticated';
    execute 'grant select on public.email_outbox to authenticated';  -- the policy above lets only admins see rows
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 3. QUEUE + TRIGGERS (real status changes only)
-- ---------------------------------------------------------------------
create or replace function public.queue_email(p_kind text, p_key text, p_order_id bigint, p_refund_id bigint,
                                              p_recipient uuid, p_role text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_recipient is null then
    return;
  end if;
  insert into email_outbox (kind, event_key, order_id, refund_id, recipient_id, recipient_role)
  values (p_kind, p_key, p_order_id, p_refund_id, p_recipient, p_role)
  on conflict (event_key) do nothing;
end;
$$;
revoke execute on function public.queue_email(text, text, bigint, bigint, uuid, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.queue_email(text, text, bigint, bigint, uuid, text) from anon, authenticated';
  end if;
end $$;

-- new order → that order's farmer
create or replace function public.email_on_new_order()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform queue_email('new_order', 'new_order:' || new.order_id, new.order_id, null, new.farmer_id, 'farmer');
  return null;
end;
$$;

-- Pending → Confirmed, anything → Completed, refund recorded on the order
create or replace function public.email_on_order_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.order_status = 'Confirmed' and old.order_status = 'Pending' then
    perform queue_email('order_confirmed', 'order_confirmed:' || new.order_id, new.order_id, null, new.buyer_id, 'buyer');
  end if;
  if new.order_status = 'Completed' and old.order_status is distinct from 'Completed' then
    perform queue_email('order_completed', 'order_completed:' || new.order_id, new.order_id, null, new.buyer_id, 'buyer');
  end if;
  if new.refund_recorded_at is not null and old.refund_recorded_at is null and coalesce(new.refund_amount, 0) > 0 then
    perform queue_email('refund_processed', 'refund_processed:order:' || new.order_id, new.order_id, null, new.buyer_id, 'buyer');
  end if;
  return null;
end;
$$;

-- refund request Resolved WITH a recorded refund (submitted / under review / approved never send)
create or replace function public.email_on_refund_resolved()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'Resolved' and old.status is distinct from 'Resolved'
     and coalesce(new.refund_amount, 0) > 0 and nullif(btrim(coalesce(new.refund_reference, '')), '') is not null then
    perform queue_email('refund_processed', 'refund_processed:refund:' || new.refund_id, new.order_id, new.refund_id, new.buyer_id, 'buyer');
  end if;
  return null;
end;
$$;

revoke execute on function public.email_on_new_order() from public;
revoke execute on function public.email_on_order_change() from public;
revoke execute on function public.email_on_refund_resolved() from public;

drop trigger if exists orders_email_new on public.orders;
create trigger orders_email_new
  after insert on public.orders
  for each row execute function public.email_on_new_order();

drop trigger if exists orders_email_change on public.orders;
create trigger orders_email_change
  after update of order_status, refund_recorded_at on public.orders
  for each row execute function public.email_on_order_change();

drop trigger if exists refund_requests_email on public.refund_requests;
create trigger refund_requests_email
  after update of status on public.refund_requests
  for each row execute function public.email_on_refund_resolved();


-- ---------------------------------------------------------------------
-- 4. WAKE THE SENDER (pg_net) — runs after the transaction is saved
-- ---------------------------------------------------------------------
create or replace function public.kick_email_sender(p_only_if_due boolean default false)
returns boolean
language plpgsql security definer set search_path = public, private
as $$
declare
  v_url text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    return false;
  end if;
  select site_url into v_url from private.email_settings where id and secret_hash is not null;
  if v_url is null then
    return false;
  end if;
  if p_only_if_due and not exists (
       select 1 from email_outbox
       where status = 'pending'
          or (status = 'sending' and claimed_at < now() - interval '5 minutes')
          or (status = 'failed' and attempts < 5 and claimed_at < now() - attempts * interval '10 minutes')) then
    return false;
  end if;
  begin
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := ''{"Content-Type": "application/json"}''::jsonb)'
      using v_url || '/api/send-emails';
  exception when others then
    return false;  -- never break the order because the wake-up call failed
  end;
  return true;
end;
$$;
revoke execute on function public.kick_email_sender(boolean) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.kick_email_sender(boolean) from anon, authenticated';
  end if;
end $$;

create or replace function public.email_outbox_kick()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform kick_email_sender(false);
  return null;
end;
$$;
revoke execute on function public.email_outbox_kick() from public;

drop trigger if exists email_outbox_kick on public.email_outbox;
create trigger email_outbox_kick
  after insert on public.email_outbox
  for each statement execute function public.email_outbox_kick();


-- ---------------------------------------------------------------------
-- 5. FOR THE VERCEL FUNCTION (needs the secret)
-- ---------------------------------------------------------------------
-- Everything one email needs. Built at send time from the database (no sample data).
create or replace function public.email_job_payload(p_email_id bigint)
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'email_id', e.email_id,
    'kind', e.kind,
    'event_at', e.event_at,
    'recipient_role', e.recipient_role,
    'recipient_name', case when e.recipient_role = 'buyer' then coalesce(nullif(btrim(o.contact_name), ''), r.full_name) else r.full_name end,
    'recipient_email', r.email,
    'recipient_status', r.account_status,
    'order_id', o.order_id,
    'order_no', public.order_no(o.order_id),
    'order_date', o.order_date,
    'order_status', o.order_status,
    'confirmed_at', o.confirmed_at,
    'completed_at', o.completed_at,
    'delivery_option', o.delivery_option,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'total_amount', o.total_amount,
    'farm_name', coalesce(nullif(btrim(f.farm_name), ''), f.full_name),
    -- the farmer email shows the buyer's name only (no address, phone or email)
    'buyer_name', case when e.kind = 'new_order' then coalesce(nullif(btrim(o.contact_name), ''), b.full_name) end,
    'items', (select coalesce(json_agg(json_build_object('name', coalesce(p.product_name, 'Product'), 'unit', p.unit,
                                                         'quantity', i.quantity, 'unit_price', i.unit_price, 'subtotal', i.subtotal)
                                       order by i.order_item_id), '[]'::json)
              from order_items i left join products p on p.product_id = i.product_id
              where i.order_id = o.order_id),
    'has_unrated', case when e.kind = 'order_completed' then exists (
                     select 1 from order_items i where i.order_id = o.order_id
                     and not exists (select 1 from product_reviews pr where pr.order_item_id = i.order_item_id)) end,
    'refund', case
      when e.kind = 'refund_processed' and e.refund_id is not null then (
        select json_build_object(
          'source', 'request',
          'refund_id', rr.refund_id,
          'refund_no', 'RF-' || lpad(rr.refund_id::text, 5, '0'),
          'amount', rr.refund_amount,
          'reference', rr.refund_reference,
          'recorded_at', rr.resolved_at,
          'status', rr.status,
          'message', rr.admin_message,
          'items', (select coalesce(json_agg(json_build_object('name', coalesce(p.product_name, 'Product'), 'unit', p.unit,
                                                               'quantity', ri.quantity_missing) order by ri.order_item_id), '[]'::json)
                    from refund_request_items ri
                    join order_items i on i.order_item_id = ri.order_item_id
                    left join products p on p.product_id = i.product_id
                    where ri.refund_id = rr.refund_id))
        from refund_requests rr where rr.refund_id = e.refund_id)
      when e.kind = 'refund_processed' then json_build_object(
          'source', 'cancellation',
          'refund_id', null,
          'refund_no', null,
          'amount', o.refund_amount,
          'reference', o.refund_reference,
          'recorded_at', o.refund_recorded_at,
          'status', 'Order cancelled · refund recorded',
          'message', o.cancel_reason,
          'items', null)
      end
  )
  from email_outbox e
  join orders o on o.order_id = e.order_id
  left join profiles r on r.user_id = e.recipient_id
  left join profiles f on f.user_id = o.farmer_id
  left join profiles b on b.user_id = o.buyer_id
  where e.email_id = p_email_id;
$$;
revoke execute on function public.email_job_payload(bigint) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.email_job_payload(bigint) from anon, authenticated';
  end if;
end $$;

-- Takes up to p_limit emails that are due. A failed email waits 10, 20, 30, 40 minutes between tries (5 tries).
create or replace function public.claim_email_jobs(p_secret text, p_limit integer default 10)
returns json
language plpgsql security definer set search_path = public, private
as $$
declare
  v_ids bigint[];
begin
  if not private.email_secret_ok(p_secret) then
    raise exception 'Not allowed.';
  end if;
  select array_agg(email_id order by email_id) into v_ids
  from (
    select email_id from email_outbox
    where status = 'pending'
       or (status = 'sending' and claimed_at < now() - interval '5 minutes')
       or (status = 'failed' and attempts < 5 and claimed_at < now() - attempts * interval '10 minutes')
    order by email_id
    limit greatest(1, least(coalesce(p_limit, 10), 25))
    for update skip locked
  ) due;
  if v_ids is null then
    return '[]'::json;
  end if;
  update email_outbox set status = 'sending', attempts = attempts + 1, claimed_at = now(), last_error = null
  where email_id = any (v_ids);
  return (select json_agg(public.email_job_payload(id) order by id) from unnest(v_ids) as id);
end;
$$;

create or replace function public.finish_email_job(p_secret text, p_email_id bigint, p_result text,
                                                   p_sent_to text default null, p_error text default null)
returns void
language plpgsql security definer set search_path = public, private
as $$
begin
  if not private.email_secret_ok(p_secret) then
    raise exception 'Not allowed.';
  end if;
  if p_result not in ('sent', 'failed', 'skipped') then
    raise exception 'Unknown result.';
  end if;
  update email_outbox
  set status = p_result,
      sent_at = case when p_result = 'sent' then now() else sent_at end,
      sent_to = coalesce(left(p_sent_to, 254), sent_to),
      last_error = case when p_result = 'sent' then null else left(coalesce(p_error, 'The email could not be sent.'), 300) end
  where email_id = p_email_id and status = 'sending';
end;
$$;

revoke execute on function public.claim_email_jobs(text, integer) from public;
revoke execute on function public.finish_email_job(text, bigint, text, text, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    -- the Vercel function calls these with the public anon key + the secret
    execute 'grant execute on function public.claim_email_jobs(text, integer) to anon, authenticated';
    execute 'grant execute on function public.finish_email_job(text, bigint, text, text, text) to anon, authenticated';
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 6. ADMINS: retry a failed / skipped email
-- ---------------------------------------------------------------------
create or replace function public.admin_retry_email(p_email_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only eFarm admins can retry emails.';
  end if;
  update email_outbox set status = 'pending', attempts = 0, last_error = null, claimed_at = null
  where email_id = p_email_id and status in ('failed', 'skipped');
  if not found then
    raise exception 'This email is not waiting for a retry.';
  end if;
end;
$$;
revoke execute on function public.admin_retry_email(bigint) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.admin_retry_email(bigint) from anon';
    execute 'grant execute on function public.admin_retry_email(bigint) to authenticated';
  end if;
end $$;


-- ---------------------------------------------------------------------
-- 7. EVERY 10 MINUTES: retries + anything queued while the site was quiet
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'efarm-send-emails';
    perform cron.schedule('efarm-send-emails', '*/10 * * * *', 'select public.kick_email_sender(true)');
  else
    raise notice 'pg_cron is not enabled: enable it, then run this file again to schedule email retries.';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 8. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'email outbox + RLS' as item,
       case when (select relrowsecurity from pg_class where oid = 'public.email_outbox'::regclass) then 'OK' else 'MISSING' end as status
union all
select 'triggers',
       case when (select count(*) from pg_trigger where tgname in ('orders_email_new', 'orders_email_change', 'refund_requests_email', 'email_outbox_kick')) = 4
            then 'OK' else 'MISSING' end
union all
select 'pg_net (wakes the sender)',
       case when exists (select 1 from pg_extension where extname = 'pg_net') then 'OK' else 'ENABLE PG_NET' end
union all
select 'retry job (every 10 minutes)',
       case when exists (select 1 from pg_extension where extname = 'pg_cron') then 'OK' else 'ENABLE PG_CRON' end
union all
select 'email secret saved',
       case when (select secret_hash is not null from private.email_settings where id) then 'OK' else 'NOT SET (step 3 of INSTALL-v36)' end;
