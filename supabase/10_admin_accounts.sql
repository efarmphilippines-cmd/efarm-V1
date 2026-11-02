-- =====================================================================
-- eFarm update 10: admin account management (deactivate, reactivate,
-- delete), an audit log, and notifications for ADMINS.
-- Run ONCE in Supabase: SQL Editor > New query (snippet) > paste > Run
-- (after 09). Safe to run again. No order, payment or product history is
-- ever deleted by this file or by the functions it adds.
--
-- WHY THESE FUNCTIONS (and not a simple "delete" in the website):
--   orders.buyer_id / orders.farmer_id point to profiles, and the database
--   refuses to delete a profile that still has orders (and ordered
--   products). That protects sales history. So:
--   * Deactivate  = account_status 'suspended' + Supabase sign-in blocked
--                   (auth.users.banned_until). Reactivate lifts both.
--   * Delete      = admin_delete_account():
--       - no orders ever  → the Supabase sign-in account is deleted, which
--                           also deletes the profile, unused products,
--                           crops and notifications (existing cascades);
--       - has orders      → the account is CLOSED AND ANONYMIZED: sign-in
--                           removed, personal details erased, status
--                           'deleted'; orders, prices and payments stay.
--       - open orders (Pending/Confirmed) → refused until they are
--                           completed or cancelled (deactivate instead).
--   These run inside the database (SECURITY DEFINER) and check is_admin()
--   themselves, so no secret service-role key is ever needed in the website.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. NEW ACCOUNT STATUS: 'deleted' (closed and anonymized)
-- ---------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_account_status_check;
alter table public.profiles add constraint profiles_account_status_check
  check (account_status in ('pending', 'active', 'rejected', 'suspended', 'deleted'));

-- Same rules as before, plus: 'deleted' can only be set (and never undone)
-- by admin_delete_account().
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
  -- The Supabase dashboard / SQL Editor and the database's own functions are trusted.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.user_id <> old.user_id or new.email <> old.email or new.created_at <> old.created_at then
    raise exception 'This field cannot be changed.';
  end if;

  if (new.user_role <> old.user_role or new.account_status <> old.account_status)
     and not public.is_admin() then
    raise exception 'Only an admin can change roles or account status.';
  end if;

  if old.account_status = 'deleted' then
    raise exception 'This account was deleted and cannot be changed.';
  end if;

  if new.account_status = 'deleted' then
    raise exception 'Use Delete Account to delete an account.';
  end if;

  -- An admin cannot remove their own admin access by accident.
  if new.user_id = auth.uid() and old.user_role = 'admin'
     and (new.user_role <> 'admin' or new.account_status <> 'active') then
    raise exception 'Admins cannot downgrade their own account.';
  end if;

  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 2. SIGN-IN BLOCK follows the account status
--    suspended / deleted → Supabase refuses to sign the person in and
--    their open sessions are ended. Back to active → allowed again.
-- ---------------------------------------------------------------------
create or replace function public.sync_sign_in_block()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.account_status in ('suspended', 'deleted') then
    update auth.users set banned_until = timestamptz '2999-12-31 00:00:00+00' where id = new.user_id;
    delete from auth.sessions where user_id = new.user_id;
  elsif old.account_status in ('suspended', 'deleted') then
    update auth.users set banned_until = null where id = new.user_id;
  end if;
  return new;
end;
$$;

revoke execute on function public.sync_sign_in_block() from public, anon, authenticated;

drop trigger if exists profiles_sync_sign_in_block on public.profiles;
create trigger profiles_sync_sign_in_block
  after update of account_status on public.profiles
  for each row
  when (old.account_status is distinct from new.account_status)
  execute function public.sync_sign_in_block();

-- Accounts that were already suspended before this update are blocked too
update auth.users u set banned_until = timestamptz '2999-12-31 00:00:00+00'
from public.profiles p
where p.user_id = u.id and p.account_status in ('suspended', 'deleted') and u.banned_until is null;


-- ---------------------------------------------------------------------
-- 3. AUDIT LOG (written only by the functions below; admins can read it)
--    Stores who, what, which account, when and why — no emails or phones.
-- ---------------------------------------------------------------------
create table if not exists public.admin_audit_log (
  log_id       bigint generated always as identity primary key,
  admin_id     uuid default auth.uid() references public.profiles (user_id) on delete set null,
  admin_name   text,
  action       text not null check (action in ('deactivated', 'reactivated', 'deleted', 'anonymized')),
  target_id    uuid not null,              -- no link: the account may no longer exist
  target_role  text not null,
  target_name  text not null,              -- 'Deleted account' after a deletion
  reason       text check (reason is null or char_length(reason) <= 300),
  created_at   timestamptz not null default now()
);

create index if not exists admin_audit_log_time_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_idx on public.admin_audit_log (target_id);

alter table public.admin_audit_log enable row level security;

drop policy if exists "audit log: admins can read" on public.admin_audit_log;
create policy "audit log: admins can read"
  on public.admin_audit_log for select to authenticated
  using (public.is_admin());

revoke all on public.admin_audit_log from anon, authenticated;
grant select on public.admin_audit_log to authenticated;


-- ---------------------------------------------------------------------
-- 4. DEACTIVATE / REACTIVATE (consumer and farmer accounts only)
-- ---------------------------------------------------------------------
create or replace function public.admin_set_account_active(p_user uuid, p_active boolean, p_reason text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_target profiles%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_next   text;
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can do this.';
  end if;
  if p_user = auth.uid() then
    raise exception 'You cannot deactivate your own account.';
  end if;
  select * into v_target from profiles where user_id = p_user for update;
  if not found then
    raise exception 'Account not found.';
  end if;
  if v_target.user_role not in ('buyer', 'farmer') then
    raise exception 'Only consumer and farmer accounts can be managed here.';
  end if;
  if v_target.account_status = 'deleted' then
    raise exception 'This account was deleted and cannot be reactivated.';
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'Keep the reason to 300 characters.';
  end if;

  if p_active then
    if v_target.account_status <> 'suspended' then
      raise exception 'Only a deactivated account can be reactivated.';
    end if;
    v_next := 'active';
  else
    if v_target.account_status = 'suspended' then
      raise exception 'This account is already deactivated.';
    end if;
    v_next := 'suspended';
  end if;

  update profiles set account_status = v_next where user_id = p_user;

  insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name, reason)
  values (auth.uid(), (select full_name from profiles where user_id = auth.uid()),
          case when p_active then 'reactivated' else 'deactivated' end,
          p_user, v_target.user_role, v_target.full_name, v_reason);

  return v_next;
end;
$$;

revoke execute on function public.admin_set_account_active(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_account_active(uuid, boolean, text) to authenticated;


-- ---------------------------------------------------------------------
-- 5. DELETE ACCOUNT
--    Returns { mode: 'deleted' | 'anonymized', files: [photo addresses] }
--    so the website can also remove the account's photos from Storage.
-- ---------------------------------------------------------------------
create or replace function public.admin_delete_account(p_user uuid, p_confirm_email text, p_reason text default null)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_target   profiles%rowtype;
  v_reason   text := nullif(btrim(coalesce(p_reason, '')), '');
  v_open     integer;
  v_history  boolean;
  v_files    text[] := '{}';
  v_alias    text;
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can do this.';
  end if;
  if p_user = auth.uid() then
    raise exception 'You cannot delete your own account.';
  end if;
  select * into v_target from profiles where user_id = p_user for update;
  if not found then
    raise exception 'Account not found.';
  end if;
  if v_target.user_role not in ('buyer', 'farmer') then
    raise exception 'Only consumer and farmer accounts can be deleted here.';
  end if;
  if v_target.account_status = 'deleted' then
    raise exception 'This account was already deleted.';
  end if;
  if lower(btrim(coalesce(p_confirm_email, ''))) <> lower(v_target.email) then
    raise exception 'The email you typed does not match this account.';
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'Keep the reason to 300 characters.';
  end if;

  select count(*) into v_open from orders
  where (buyer_id = p_user or farmer_id = p_user) and order_status in ('Pending', 'Confirmed');
  if v_open > 0 then
    raise exception 'This account still has % open % (Pending or Confirmed). Complete or cancel %, or deactivate the account instead.',
      v_open, case when v_open = 1 then 'order' else 'orders' end, case when v_open = 1 then 'it' else 'them' end;
  end if;

  v_history := exists (select 1 from orders where buyer_id = p_user or farmer_id = p_user);

  -- Photos to remove from Storage: the profile photo and the images of products that will be deleted
  if v_target.avatar_url is not null then
    v_files := v_files || v_target.avatar_url;
  end if;
  v_files := v_files || coalesce((
    select array_agg(p.image_url) from products p
    where p.user_id = p_user and p.image_url is not null
      and (not v_history or not exists (select 1 from order_items i where i.product_id = p.product_id))
  ), '{}');

  -- Audit first (no email or phone stored)
  insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name, reason)
  values (auth.uid(), (select full_name from profiles where user_id = auth.uid()),
          case when v_history then 'anonymized' else 'deleted' end,
          p_user, v_target.user_role, 'Deleted account', v_reason);

  -- Admin notifications that name this person
  delete from admin_notifications where subject_user_id = p_user;

  if not v_history then
    -- Nothing in the records refers to this person: remove the sign-in account.
    -- (profiles, products, crops and notifications follow through the existing cascades)
    delete from auth.users where id = p_user;
    return json_build_object('mode', 'deleted', 'files', to_json(v_files));
  end if;

  -- Has order history: keep the records, erase the person.
  v_alias := 'deleted-' || substr(replace(p_user::text, '-', ''), 1, 12) || '@deleted.invalid';

  delete from products p
  where p.user_id = p_user and not exists (select 1 from order_items i where i.product_id = p.product_id);
  update products set is_active = false where user_id = p_user;          -- ordered ones stay, hidden
  delete from farmer_crops where farmer_id = p_user;
  delete from notifications where user_id = p_user;

  update orders set contact_name = 'Deleted account', contact_number = null, contact_email = null,
                    delivery_address = null, delivery_lat = null, delivery_lng = null,
                    delivery_instructions = null, notes = null
  where buyer_id = p_user;

  update profiles set
    full_name = 'Deleted account', email = v_alias, contact_number = null, address = null,
    address_house = null, address_street = null, address_barangay = null, address_city = null,
    address_province = null, address_zip = null, address_details = null, address_lat = null, address_lng = null,
    bio = null, avatar_url = null, farm_location = null, farm_barangay = null, farm_city = null,
    farm_province = null, age = null, show_age = false, years_farming = null,
    account_status = 'deleted'                                           -- also blocks sign-in (trigger above)
  where user_id = p_user;

  update auth.users set email = v_alias, phone = null, raw_user_meta_data = '{}'::jsonb,
                        banned_until = timestamptz '2999-12-31 00:00:00+00'
  where id = p_user;
  delete from auth.identities where user_id = p_user;
  delete from auth.sessions where user_id = p_user;

  return json_build_object('mode', 'anonymized', 'files', to_json(v_files));
end;
$$;

revoke execute on function public.admin_delete_account(uuid, text, text) from public, anon;
grant execute on function public.admin_delete_account(uuid, text, text) to authenticated;


-- ---------------------------------------------------------------------
-- 6. ADMIN NOTIFICATIONS (separate from consumer/farmer notifications)
--    One row per admin per event; event_key makes duplicates impossible.
--    The admin who caused an event is not notified about it.
-- ---------------------------------------------------------------------
create table if not exists public.admin_notifications (
  notification_id  bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles (user_id) on delete cascade,  -- the admin
  kind             text not null check (kind in ('new_consumer', 'new_farmer', 'new_order', 'order_paid', 'order_cancelled')),
  message          text not null,
  order_id         bigint references public.orders (order_id) on delete set null,
  subject_user_id  uuid,                                                                    -- the account it is about
  event_key        text not null,
  is_read          boolean not null default false,
  created_at       timestamptz not null default now(),
  constraint admin_notifications_once unique (user_id, event_key)
);

create index if not exists admin_notifications_user_idx on public.admin_notifications (user_id, created_at desc);

alter table public.admin_notifications enable row level security;

drop policy if exists "admin notifications: read own" on public.admin_notifications;
create policy "admin notifications: read own"
  on public.admin_notifications for select to authenticated
  using (user_id = auth.uid() and public.is_admin());

drop policy if exists "admin notifications: mark own as read" on public.admin_notifications;
create policy "admin notifications: mark own as read"
  on public.admin_notifications for update to authenticated
  using (user_id = auth.uid() and public.is_admin())
  with check (user_id = auth.uid());

revoke all on public.admin_notifications from anon, authenticated;
grant select on public.admin_notifications to authenticated;
grant update (is_read) on public.admin_notifications to authenticated;

create or replace function public.notify_admins(p_kind text, p_message text, p_order bigint, p_subject uuid, p_key text)
returns void
language sql security definer set search_path = public
as $$
  insert into admin_notifications (user_id, kind, message, order_id, subject_user_id, event_key)
  select a.user_id, p_kind, p_message, p_order, p_subject, p_key
  from profiles a
  where a.user_role = 'admin' and a.account_status = 'active'
    and a.user_id is distinct from auth.uid()
  on conflict (user_id, event_key) do nothing;
$$;

revoke execute on function public.notify_admins(text, text, bigint, uuid, text) from public, anon, authenticated;

-- New sign-ups (the sign-up trigger creates the profile)
create or replace function public.notify_admins_on_signup()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.user_role = 'buyer' then
    perform notify_admins('new_consumer', new.full_name || ' registered as a consumer.', null, new.user_id, 'signup:' || new.user_id);
  elsif new.user_role = 'farmer' then
    perform notify_admins('new_farmer',
      new.full_name || coalesce(' (' || nullif(btrim(new.farm_name), '') || ')', '')
      || ' registered as a farmer and is waiting for approval.', null, new.user_id, 'signup:' || new.user_id);
  end if;
  return new;
end;
$$;

revoke execute on function public.notify_admins_on_signup() from public, anon, authenticated;

drop trigger if exists profiles_notify_admins on public.profiles;
create trigger profiles_notify_admins
  after insert on public.profiles
  for each row execute function public.notify_admins_on_signup();

-- Orders: new, paid, cancelled
create or replace function public.notify_admins_on_order()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no   text := 'EF-' || lpad(new.order_id::text, greatest(5, char_length(new.order_id::text)), '0');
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
                          || case when auth.uid() = new.buyer_id then ' by the buyer.'
                                  when auth.uid() = new.farmer_id then ' by the farmer.' else '.' end,
                          new.order_id, null, 'cancelled:' || new.order_id);
  end if;

  return new;
end;
$$;

revoke execute on function public.notify_admins_on_order() from public, anon, authenticated;

drop trigger if exists orders_notify_admins_new on public.orders;
create trigger orders_notify_admins_new
  after insert on public.orders
  for each row execute function public.notify_admins_on_order();

drop trigger if exists orders_notify_admins_change on public.orders;
create trigger orders_notify_admins_change
  after update of payment_status, order_status on public.orders
  for each row execute function public.notify_admins_on_order();

-- Live updates for the admin bell
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'admin_notifications') then
    alter publication supabase_realtime add table public.admin_notifications;
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'deleted status allowed' as item,
       case when exists (select 1 from pg_constraint where conname = 'profiles_account_status_check'
                         and pg_get_constraintdef(oid) like '%deleted%') then 'OK' else 'MISSING' end as result
union all
select 'sign-in block trigger', case when exists (select 1 from pg_trigger where tgname = 'profiles_sync_sign_in_block') then 'OK' else 'MISSING' end
union all
select 'audit log + RLS', case when (select relrowsecurity from pg_class where oid = 'public.admin_audit_log'::regclass) then 'OK' else 'MISSING' end
union all
select 'account functions',
       case when (select count(*) from pg_proc where proname in ('admin_set_account_active', 'admin_delete_account')) = 2 then 'OK' else 'MISSING' end
union all
select 'admin notifications + RLS', case when (select relrowsecurity from pg_class where oid = 'public.admin_notifications'::regclass) then 'OK' else 'MISSING' end
union all
select 'admin notification triggers',
       case when (select count(*) from pg_trigger where tgname in ('profiles_notify_admins', 'orders_notify_admins_new', 'orders_notify_admins_change')) = 3
            then 'OK' else 'MISSING' end
union all
select 'farmer + consumer notifications kept',
       case when (select count(*) from pg_trigger where tgname in ('orders_notify_buyer', 'orders_notify_farmer_new', 'orders_notify_farmer_change')) = 3
            then 'OK' else 'MISSING' end;
