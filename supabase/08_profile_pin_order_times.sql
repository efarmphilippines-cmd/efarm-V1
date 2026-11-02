-- =====================================================================
-- eFarm update 08: saved map pin on the consumer profile, and the real
-- time of each order event (for the order timeline).
-- Run ONCE in Supabase: SQL Editor > New query (snippet) > paste > Run
-- (after 07). Safe to run again. It only ADDS columns and triggers;
-- nothing existing is changed or deleted.
--
-- 1. profiles.address_lat / address_lng: the map pin the consumer
--    confirmed for their SAVED address (My Account). If the address is
--    edited without confirming a new pin, the old pin is cleared so it
--    can never point to the wrong place. Orders keep their own pin and
--    address (07), so old orders never change.
-- 2. orders.confirmed_at / paid_at / completed_at / cancelled_at: written
--    ONLY by the database at the moment the status really changes
--    (update_order_status / set_payment_status). Nobody can type them in.
--    Older orders: confirmed/paid times are copied from the notifications
--    that 07 already recorded; times that were never recorded stay empty
--    (the website then shows "time not recorded" instead of guessing).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PROFILE PIN
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists address_lat numeric(9, 6) check (address_lat is null or address_lat between -90 and 90),
  add column if not exists address_lng numeric(9, 6) check (address_lng is null or address_lng between -180 and 180);

comment on column public.profiles.address_lat is 'Map pin the consumer confirmed for the saved address (empty if none).';

create or replace function public.profiles_check_pin()
returns trigger
language plpgsql set search_path = public
as $$
begin
  -- both or neither
  if (new.address_lat is null) <> (new.address_lng is null) then
    raise exception 'The map location is incomplete. Please confirm the pin again.';
  end if;
  -- address edited but the pin was not re-confirmed → drop the old pin
  if tg_op = 'UPDATE'
     and (new.address_house, new.address_street, new.address_barangay, new.address_city, new.address_province, new.address_zip)
         is distinct from
         (old.address_house, old.address_street, old.address_barangay, old.address_city, old.address_province, old.address_zip)
     and (new.address_lat, new.address_lng) is not distinct from (old.address_lat, old.address_lng) then
    new.address_lat := null;
    new.address_lng := null;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_check_pin on public.profiles;
create trigger profiles_check_pin
  before insert or update on public.profiles
  for each row execute function public.profiles_check_pin();


-- ---------------------------------------------------------------------
-- 2. ORDER EVENT TIMES
-- ---------------------------------------------------------------------
alter table public.orders
  add column if not exists confirmed_at timestamptz,
  add column if not exists paid_at      timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists cancelled_at timestamptz;

comment on column public.orders.paid_at is 'When the payment was marked Paid (empty while Unpaid). Set by the database only.';

create or replace function public.stamp_order_events()
returns trigger
language plpgsql set search_path = public
as $$
begin
  -- Website users can never type these times in: whatever an update asks for, the old value is kept
  -- and only the status changes below set them. (The trusted database owner, e.g. the one-time copy
  -- at the end of this file, is allowed to fill them.)
  if current_user in ('authenticated', 'anon') then
    new.confirmed_at := old.confirmed_at;
    new.paid_at      := old.paid_at;
    new.completed_at := old.completed_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  if new.order_status is distinct from old.order_status then
    if new.order_status = 'Confirmed' and old.order_status = 'Pending' then
      new.confirmed_at := now();
    elsif new.order_status = 'Completed' then
      new.completed_at := now();
    elsif new.order_status = 'Cancelled' then
      new.cancelled_at := now();
    end if;
  end if;

  if new.payment_status is distinct from old.payment_status then
    new.paid_at := case when new.payment_status = 'Paid' then now() else null end;
  end if;

  return new;
end;
$$;

revoke execute on function public.stamp_order_events() from public, anon, authenticated;
revoke execute on function public.profiles_check_pin() from public, anon, authenticated;

drop trigger if exists orders_stamp_events on public.orders;
create trigger orders_stamp_events
  before update on public.orders
  for each row execute function public.stamp_order_events();

-- Older orders: copy the times that were really recorded (by the 07 notifications). Nothing is guessed.
do $$
begin
  update public.orders o
  set confirmed_at = n.created_at
  from public.notifications n
  where n.order_id = o.order_id and n.kind = 'order_confirmed'
    and o.confirmed_at is null and o.order_status in ('Confirmed', 'Completed');

  update public.orders o
  set paid_at = n.created_at
  from public.notifications n
  where n.order_id = o.order_id and n.kind = 'payment_paid'
    and o.paid_at is null and o.payment_status = 'Paid';
end;
$$;


-- ---------------------------------------------------------------------
-- 3. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'profile pin columns' as item,
       case when (select count(*) from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name in ('address_lat', 'address_lng')) = 2
            then 'OK' else 'MISSING' end as result
union all
select 'order time columns',
       case when (select count(*) from information_schema.columns
                  where table_schema = 'public' and table_name = 'orders'
                    and column_name in ('confirmed_at', 'paid_at', 'completed_at', 'cancelled_at')) = 4
            then 'OK' else 'MISSING' end
union all
select 'order time trigger', case when exists (select 1 from pg_trigger where tgname = 'orders_stamp_events') then 'OK' else 'MISSING' end
union all
select 'profile pin trigger', case when exists (select 1 from pg_trigger where tgname = 'profiles_check_pin') then 'OK' else 'MISSING' end;
