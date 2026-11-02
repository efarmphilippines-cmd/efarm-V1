-- =====================================================================
-- eFarm update 09: richer farmer profile, public farmer page, and
-- notifications for FARMERS.
-- Run ONCE in Supabase: SQL Editor > New query (snippet) > paste > Run
-- (after 08). Safe to run again. It only ADDS columns, a table, functions
-- and a trigger; nothing existing is deleted. Consumer notifications keep
-- working exactly as before.
--
-- 1. profiles.age + profiles.show_age: entered by the farmer (18–100).
--    Hidden from the public unless the farmer turns show_age on (default off).
-- 2. profiles.farm_barangay / farm_city / farm_province: the general area
--    of the farm, shown publicly. (farm_location stays as the optional
--    extra detail, e.g. the sitio, as before.) No map pin: an exact point
--    could be the farmer's home.
-- 3. farmer_crops: "Crops I Grow". One row per crop (name + short
--    description), up to 12 per farmer. Only the farmer (or an admin) can
--    see or change their list through the table; the public sees it only
--    through farmer_public_profile().
-- 4. farmer_public_profile(id): ONE approved farmer's public details.
--    Never returns email, phone or home address; age only if show_age.
--    farmer_directory() also returns the farm area now.
-- 5. Farmer notifications, written ONLY by the database:
--      new_order            a buyer placed an order with this farm
--      gcash_reference      the buyer entered their GCash reference
--      farmer_payment_paid  an ADMIN marked the order as paid
--      order_cancelled      the BUYER or an ADMIN cancelled the order
--    A farmer is never notified about something they did themselves.
--    The existing unique (order_id, kind) rule prevents duplicates.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1 + 2. PROFILE COLUMNS
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists age smallint check (age is null or age between 18 and 100),
  add column if not exists show_age boolean not null default false,
  add column if not exists farm_barangay text check (farm_barangay is null or char_length(farm_barangay) <= 80),
  add column if not exists farm_city text check (farm_city is null or char_length(farm_city) <= 80),
  add column if not exists farm_province text check (farm_province is null or char_length(farm_province) <= 80);

-- About Me: at most 600 characters, checked only when the text is CHANGED
-- (an older, longer text is kept and never blocks other updates such as an approval)
alter table public.profiles drop constraint if exists profiles_bio_length;

create or replace function public.profiles_check_bio()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.bio is not null and char_length(new.bio) > 600
     and (tg_op = 'INSERT' or new.bio is distinct from old.bio) then
    raise exception 'About Me can be at most 600 characters.';
  end if;
  return new;
end;
$$;

revoke execute on function public.profiles_check_bio() from public, anon, authenticated;

drop trigger if exists profiles_check_bio on public.profiles;
create trigger profiles_check_bio
  before insert or update of bio on public.profiles
  for each row execute function public.profiles_check_bio();

comment on column public.profiles.age is 'Age entered by the farmer. Public only when show_age is true.';
comment on column public.profiles.show_age is 'Farmer chose to show their age on the public profile (default: hidden).';
comment on column public.profiles.farm_barangay is 'Barangay of the farm (public, general area only).';


-- ---------------------------------------------------------------------
-- 3. CROPS I GROW
-- ---------------------------------------------------------------------
create table if not exists public.farmer_crops (
  crop_id     bigint generated always as identity primary key,
  farmer_id   uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  crop_name   text not null check (char_length(btrim(crop_name)) between 2 and 60),
  description text check (description is null or char_length(description) <= 200),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

create unique index if not exists farmer_crops_one_name on public.farmer_crops (farmer_id, lower(btrim(crop_name)));
create index if not exists farmer_crops_farmer_idx on public.farmer_crops (farmer_id, sort_order);

-- At most 12 crops per farmer, and only farmer accounts can have crops
create or replace function public.farmer_crops_check()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from profiles where user_id = new.farmer_id and user_role = 'farmer') then
    raise exception 'Only farmer accounts can list crops.';
  end if;
  if tg_op = 'INSERT' and (select count(*) from farmer_crops where farmer_id = new.farmer_id) >= 12 then
    raise exception 'You can list up to 12 crops.';
  end if;
  new.crop_name := btrim(new.crop_name);
  new.description := nullif(btrim(new.description), '');
  return new;
end;
$$;

revoke execute on function public.farmer_crops_check() from public, anon, authenticated;

drop trigger if exists farmer_crops_check on public.farmer_crops;
create trigger farmer_crops_check
  before insert or update on public.farmer_crops
  for each row execute function public.farmer_crops_check();

alter table public.farmer_crops enable row level security;

drop policy if exists "farmer crops: own or admin can read" on public.farmer_crops;
create policy "farmer crops: own or admin can read"
  on public.farmer_crops for select to authenticated
  using (farmer_id = auth.uid() or public.is_admin());

drop policy if exists "farmer crops: farmer adds own" on public.farmer_crops;
create policy "farmer crops: farmer adds own"
  on public.farmer_crops for insert to authenticated
  with check (farmer_id = auth.uid() or public.is_admin());

drop policy if exists "farmer crops: farmer edits own" on public.farmer_crops;
create policy "farmer crops: farmer edits own"
  on public.farmer_crops for update to authenticated
  using (farmer_id = auth.uid() or public.is_admin())
  with check (farmer_id = auth.uid() or public.is_admin());

drop policy if exists "farmer crops: farmer deletes own" on public.farmer_crops;
create policy "farmer crops: farmer deletes own"
  on public.farmer_crops for delete to authenticated
  using (farmer_id = auth.uid() or public.is_admin());

revoke all on public.farmer_crops from anon, authenticated;
grant select, insert, update, delete on public.farmer_crops to authenticated;


-- ---------------------------------------------------------------------
-- 4. PUBLIC FARMER PROFILE (approved farmers only, public fields only)
-- ---------------------------------------------------------------------
create or replace function public.farmer_public_profile(p_farmer uuid)
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'user_id', p.user_id,
    'full_name', p.full_name,
    'farm_name', p.farm_name,
    'farm_location', p.farm_location,
    'farm_barangay', p.farm_barangay,
    'farm_city', p.farm_city,
    'farm_province', p.farm_province,
    'bio', p.bio,
    'avatar_url', p.avatar_url,
    'years_farming', p.years_farming,
    'age', case when p.show_age then p.age else null end,
    'member_since', p.created_at,
    'crops', coalesce((select json_agg(json_build_object('crop_name', c.crop_name, 'description', c.description)
                                       order by c.sort_order, c.crop_id)
                       from farmer_crops c where c.farmer_id = p.user_id), '[]'::json)
  )
  from profiles p
  where p.user_id = p_farmer and p.user_role = 'farmer' and p.account_status = 'active';
$$;

grant execute on function public.farmer_public_profile(uuid) to anon, authenticated;

-- The farmer list also gives the general farm area (still NO email, phone or age)
drop function if exists public.farmer_directory();
create function public.farmer_directory()
returns table (
  user_id uuid, full_name text, farm_name text, farm_location text, bio text,
  avatar_url text, years_farming integer, farm_barangay text, farm_city text, farm_province text
)
language sql stable security definer set search_path = public
as $$
  select p.user_id, p.full_name, p.farm_name, p.farm_location, p.bio, p.avatar_url, p.years_farming,
         p.farm_barangay, p.farm_city, p.farm_province
  from public.profiles p
  where p.user_role = 'farmer' and p.account_status = 'active'
  order by (p.avatar_url is null), p.full_name;
$$;

grant execute on function public.farmer_directory() to anon, authenticated;


-- ---------------------------------------------------------------------
-- 5. FARMER NOTIFICATIONS
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('payment_paid', 'order_confirmed',                                        -- consumers (07)
                  'new_order', 'gcash_reference', 'farmer_payment_paid', 'order_cancelled')); -- farmers (09)

create or replace function public.notify_farmer_on_order()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no  text := 'EF-' || lpad(new.order_id::text, greatest(5, char_length(new.order_id::text)), '0');
  v_me  uuid := auth.uid();
begin
  -- The farmer did it themselves: nothing to tell them
  if v_me is not null and v_me = new.farmer_id then
    return new;
  end if;

  if tg_op = 'INSERT' then
    insert into notifications (user_id, order_id, kind, message)
    values (new.farmer_id, new.order_id, 'new_order',
            'You received a new order. Order #' || v_no || ' is waiting for your review.')
    on conflict (order_id, kind) do nothing;
    return new;
  end if;

  -- Buyer entered a GCash reference (set_gcash_reference)
  if new.gcash_reference is not null and old.gcash_reference is null then
    insert into notifications (user_id, order_id, kind, message)
    values (new.farmer_id, new.order_id, 'gcash_reference',
            'The buyer sent GCash reference ' || new.gcash_reference || ' for Order #' || v_no
            || '. Check it in your GCash app before marking the order as paid.')
    on conflict (order_id, kind) do nothing;
  end if;

  -- Someone else (an eFarm admin) marked the payment as paid
  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    insert into notifications (user_id, order_id, kind, message)
    values (new.farmer_id, new.order_id, 'farmer_payment_paid',
            'Payment for Order #' || v_no || ' has been marked as paid.')
    on conflict (order_id, kind) do nothing;
  end if;

  -- The buyer or an admin cancelled the order
  if new.order_status = 'Cancelled' and old.order_status is distinct from 'Cancelled' then
    insert into notifications (user_id, order_id, kind, message)
    values (new.farmer_id, new.order_id, 'order_cancelled',
            case when v_me = new.buyer_id
                 then 'Order #' || v_no || ' has been cancelled by the buyer. The stock was put back.'
                 else 'Order #' || v_no || ' has been cancelled. The stock was put back.' end)
    on conflict (order_id, kind) do nothing;
  end if;

  return new;
end;
$$;

revoke execute on function public.notify_farmer_on_order() from public, anon, authenticated;

drop trigger if exists orders_notify_farmer_new on public.orders;
create trigger orders_notify_farmer_new
  after insert on public.orders
  for each row execute function public.notify_farmer_on_order();

drop trigger if exists orders_notify_farmer_change on public.orders;
create trigger orders_notify_farmer_change
  after update of payment_status, order_status, gcash_reference on public.orders
  for each row execute function public.notify_farmer_on_order();


-- ---------------------------------------------------------------------
-- 6. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'farmer profile columns' as item,
       case when (select count(*) from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles'
                    and column_name in ('age', 'show_age', 'farm_barangay', 'farm_city', 'farm_province')) = 5
            then 'OK' else 'MISSING' end as result
union all
select 'crops table + RLS', case when (select relrowsecurity from pg_class where oid = 'public.farmer_crops'::regclass) then 'OK' else 'MISSING' end
union all
select 'public farmer profile', case when exists (select 1 from pg_proc where proname = 'farmer_public_profile') then 'OK' else 'MISSING' end
union all
select 'farmer notification triggers',
       case when (select count(*) from pg_trigger where tgname in ('orders_notify_farmer_new', 'orders_notify_farmer_change')) = 2
            then 'OK' else 'MISSING' end
union all
select 'consumer notification trigger kept', case when exists (select 1 from pg_trigger where tgname = 'orders_notify_buyer') then 'OK' else 'MISSING' end;
