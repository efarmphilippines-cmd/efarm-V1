-- =====================================================================
-- eFarm update 07: consumer profile address, Delivery and Payment details,
-- and order notifications for consumers.
-- Run ONCE in Supabase: SQL Editor > New query > paste everything > Run
-- (after 01, 04, 05 and 06). Safe for existing data: it only ADDS columns,
-- one table and one trigger, and replaces place_order() with a version that
-- accepts the new (optional) details. Nothing existing is deleted.
--
-- 1. profiles: the delivery address in parts (house no., street, barangay,
--    city, province, ZIP, details). The old one-line "address" column stays
--    and is filled automatically from the parts, so every screen that reads
--    "address" keeps working.
-- 2. orders: the contact details, delivery address, confirmed map pin and
--    delivery instructions used for THAT order. Editing them at checkout does
--    not change the saved profile.
-- 3. place_order(): saves those details. Prices, stock checks, one order per
--    farm, and the payment rules are exactly the same as before.
-- 4. notifications: written ONLY by the database, when an order really
--    changes to Paid, or from Pending to Confirmed. One per order per event.
--    Consumers can read their own and mark them read, nothing else.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. PROFILES: address in parts
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists address_house    text check (address_house    is null or char_length(address_house)    <= 60),
  add column if not exists address_street   text check (address_street   is null or char_length(address_street)   <= 120),
  add column if not exists address_barangay text check (address_barangay is null or char_length(address_barangay) <= 80),
  add column if not exists address_city     text check (address_city     is null or char_length(address_city)     <= 80),
  add column if not exists address_province text check (address_province is null or char_length(address_province) <= 80),
  add column if not exists address_zip      text check (address_zip      is null or address_zip ~ '^\d{4}$'),
  add column if not exists address_details  text check (address_details  is null or char_length(address_details)  <= 200);

comment on column public.profiles.address_barangay is 'Delivery address part (consumer profile). "address" is built from the parts.';

-- One readable line from the parts: "12, Rizal St., Binday, San Fabian, Pangasinan 2433 (Near the chapel)"
create or replace function public.compose_address(
  p_house text, p_street text, p_barangay text, p_city text, p_province text, p_zip text, p_details text
)
returns text
language sql immutable set search_path = public
as $$
  select nullif(
    concat_ws(', ',
      nullif(trim(p_house), ''),
      nullif(trim(p_street), ''),
      nullif(trim(p_barangay), ''),
      nullif(trim(p_city), ''),
      nullif(trim(concat_ws(' ', nullif(trim(p_province), ''), nullif(trim(p_zip), ''))), '')
    ) || coalesce(' (' || nullif(trim(p_details), '') || ')', ''),
  '');
$$;

-- When the parts are saved, keep the one-line "address" in step.
-- If no parts were ever filled in, an older one-line address is left untouched.
create or replace function public.profiles_compose_address()
returns trigger
language plpgsql set search_path = public
as $$
declare
  v_line text := public.compose_address(new.address_house, new.address_street, new.address_barangay,
                                        new.address_city, new.address_province, new.address_zip, new.address_details);
begin
  if v_line is not null then
    new.address := v_line;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_compose_address on public.profiles;
create trigger profiles_compose_address
  before insert or update of address_house, address_street, address_barangay, address_city,
                             address_province, address_zip, address_details
  on public.profiles
  for each row execute function public.profiles_compose_address();


-- ---------------------------------------------------------------------
-- 2. ORDERS: the details used for this order
-- ---------------------------------------------------------------------
alter table public.orders
  add column if not exists contact_name          text check (contact_name is null or char_length(contact_name) between 2 and 100),
  add column if not exists contact_number        text check (contact_number is null or contact_number ~ '^(09\d{9}|\+639\d{9})$'),
  add column if not exists contact_email         text check (contact_email is null or (char_length(contact_email) <= 254 and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column if not exists delivery_address      text check (delivery_address is null or char_length(delivery_address) <= 400),
  add column if not exists delivery_lat          numeric(9, 6) check (delivery_lat is null or delivery_lat between -90 and 90),
  add column if not exists delivery_lng          numeric(9, 6) check (delivery_lng is null or delivery_lng between -180 and 180),
  add column if not exists delivery_instructions text check (delivery_instructions is null or char_length(delivery_instructions) <= 500);

comment on column public.orders.delivery_lat is 'Map pin the buyer CONFIRMED at checkout (empty if they did not confirm one).';

-- Buyers still cannot edit orders directly (they only have SELECT on orders).
-- These columns are written only by place_order() below.


-- ---------------------------------------------------------------------
-- 3. PLACE_ORDER with contact + delivery details
-- The old version (5 inputs) is replaced, so there is exactly one place_order.
-- Shown to buyers as "Door-to-Door Delivery"; stored as 'Farmer delivery' so
-- older orders and the farmer/admin screens keep working.
-- ---------------------------------------------------------------------
drop function if exists public.place_order(jsonb, text, text, text, text);
drop function if exists public.place_order(jsonb, text, text, text, text, text, text, text, text, numeric, numeric, text);

create function public.place_order(
  p_items                  jsonb,
  p_payment_method         text,
  p_delivery_option        text,
  p_gcash_reference        text default null,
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
  v_buyer      uuid := auth.uid();
  v_profile    public.profiles;
  v_ref        text := nullif(trim(coalesce(p_gcash_reference, '')), '');
  v_name       text;
  v_phone      text;
  v_email      text;
  v_address    text;
  v_lat        numeric(9, 6);
  v_lng        numeric(9, 6);
  v_instr      text;
  v_item       record;
  v_product    public.products;
  v_price      numeric(10, 2);
  v_farmer     uuid;
  v_order_id   bigint;
  v_order_ids  bigint[] := '{}';
begin
  if v_buyer is null then
    raise exception 'Please log in first.';
  end if;
  select * into v_profile from profiles where user_id = v_buyer;
  if not found or v_profile.user_role <> 'buyer' or v_profile.account_status <> 'active' then
    raise exception 'Only active buyer accounts can place orders.';
  end if;

  -- Payment (unchanged rules)
  if p_payment_method not in ('COD', 'GCash') then
    raise exception 'Choose Cash on Delivery or GCash.';
  end if;
  if p_payment_method = 'COD' then
    v_ref := null;
  elsif v_ref is not null and v_ref !~ '^[0-9A-Za-z-]{6,30}$' then
    raise exception 'The GCash reference number should be 6 to 30 letters or numbers.';
  end if;

  if p_delivery_option not in ('Pickup', 'Farmer delivery') then
    raise exception 'Choose Pick Up at the Farm or Door-to-Door Delivery.';
  end if;

  -- Contact details for this order (empty → the saved profile)
  v_name  := coalesce(nullif(trim(coalesce(p_contact_name, '')), ''), v_profile.full_name);
  v_phone := coalesce(nullif(regexp_replace(coalesce(p_contact_number, ''), '[\s-]', '', 'g'), ''), v_profile.contact_number);
  v_email := coalesce(nullif(trim(coalesce(p_contact_email, '')), ''), v_profile.email);
  if v_name is null or char_length(v_name) < 2 then
    raise exception 'Please enter the full name for this order.';
  end if;
  if v_phone is null or v_phone !~ '^(09\d{9}|\+639\d{9})$' then
    raise exception 'Please enter a valid contact number (e.g. 09171234567).';
  end if;

  -- Delivery details
  if p_delivery_option = 'Farmer delivery' then
    v_address := coalesce(nullif(trim(coalesce(p_delivery_address, '')), ''), nullif(trim(coalesce(v_profile.address, '')), ''));
    if v_address is null or char_length(v_address) < 10 then
      raise exception 'Please enter your complete delivery address.';
    end if;
    if (p_delivery_lat is null) <> (p_delivery_lng is null) then
      raise exception 'The map location is incomplete. Please confirm the pin again.';
    end if;
    v_lat := p_delivery_lat;
    v_lng := p_delivery_lng;
    v_instr := nullif(trim(coalesce(p_delivery_instructions, '')), '');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;

  -- Same as before: lock each product, check stock, use DATABASE prices, one order per farm
  for v_item in
    select (e ->> 'product_id')::bigint as product_id,
           sum((e ->> 'quantity')::int) as quantity
    from jsonb_array_elements(p_items) as e
    group by 1
    order by 1
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Quantities must be at least 1.';
    end if;

    select * into v_product from products where product_id = v_item.product_id for update;

    if not found or not v_product.is_active or not public.is_approved_farmer(v_product.user_id) then
      raise exception 'A product in your cart is no longer available.';
    end if;
    if v_product.stock < v_item.quantity then
      raise exception 'Only % % of % left.', v_product.stock, v_product.unit, v_product.product_name;
    end if;

    v_price := public.final_price(v_product);
    v_farmer := v_product.user_id;

    select o.order_id into v_order_id
    from orders o
    where o.order_id = any (v_order_ids) and o.farmer_id = v_farmer;

    if v_order_id is null then
      insert into orders (buyer_id, farmer_id, payment_method, gcash_reference, delivery_option, notes,
                          contact_name, contact_number, contact_email,
                          delivery_address, delivery_lat, delivery_lng, delivery_instructions)
      values (v_buyer, v_farmer, p_payment_method, v_ref, p_delivery_option, nullif(trim(coalesce(p_notes, '')), ''),
              v_name, v_phone, v_email,
              v_address, v_lat, v_lng, v_instr)
      returning order_id into v_order_id;
      v_order_ids := v_order_ids || v_order_id;
    end if;

    insert into order_items (order_id, product_id, quantity, unit_price, subtotal)
    values (v_order_id, v_product.product_id, v_item.quantity, v_price, v_price * v_item.quantity);

    update products set stock = stock - v_item.quantity where product_id = v_product.product_id;
    v_order_id := null;
  end loop;

  update orders o
  set total_amount = (select coalesce(sum(subtotal), 0) from order_items i where i.order_id = o.order_id)
  where o.order_id = any (v_order_ids);

  return query select unnest(v_order_ids);
end;
$$;

revoke execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text, numeric, numeric, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text, numeric, numeric, text) to authenticated;


-- ---------------------------------------------------------------------
-- 4. NOTIFICATIONS (consumers)
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  notification_id  bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles (user_id) on delete cascade,
  order_id         bigint not null references public.orders (order_id) on delete cascade,
  kind             text not null check (kind in ('payment_paid', 'order_confirmed')),
  message          text not null,
  is_read          boolean not null default false,
  created_at       timestamptz not null default now(),
  constraint notifications_one_per_event unique (order_id, kind)   -- no duplicates, ever
);

create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications: read own" on public.notifications;
create policy "notifications: read own"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications: mark own as read" on public.notifications;
create policy "notifications: mark own as read"
  on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- The website may only READ notifications and flip "is_read". It cannot add,
-- delete, or change the message: only the trigger below writes them.
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;

-- Fires only when the order REALLY changes (set_payment_status / update_order_status)
create or replace function public.notify_buyer_on_order_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_no text := 'EF-' || lpad(new.order_id::text, greatest(5, char_length(new.order_id::text)), '0');
begin
  -- Payment verified by the farmer (or an admin) through set_payment_status()
  if new.payment_status = 'Paid' and old.payment_status is distinct from 'Paid' then
    insert into notifications (user_id, order_id, kind, message)
    values (new.buyer_id, new.order_id, 'payment_paid',
            'Your payment for Order #' || v_no || ' has been marked as paid.')
    on conflict (order_id, kind) do nothing;
  end if;

  -- Farmer accepted the order (Pending → Confirmed) through update_order_status()
  if new.order_status = 'Confirmed' and old.order_status = 'Pending' then
    insert into notifications (user_id, order_id, kind, message)
    values (new.buyer_id, new.order_id, 'order_confirmed',
            case when auth.uid() = new.farmer_id
                 then 'Your order #' || v_no || ' has been confirmed by the farmer.'
                 else 'Your order #' || v_no || ' has been confirmed.' end)
    on conflict (order_id, kind) do nothing;
  end if;

  return new;
end;
$$;

revoke execute on function public.notify_buyer_on_order_change() from public, anon, authenticated;

drop trigger if exists orders_notify_buyer on public.orders;
create trigger orders_notify_buyer
  after update of payment_status, order_status on public.orders
  for each row execute function public.notify_buyer_on_order_change();

-- Live updates for the bell (Supabase Realtime still applies the RLS rules above)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'profile address columns' as item,
       case when (select count(*) from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name like 'address\_%') = 7
            then 'OK' else 'MISSING' end as result
union all
select 'order delivery columns',
       case when (select count(*) from information_schema.columns
                  where table_schema = 'public' and table_name = 'orders'
                    and column_name in ('contact_name', 'contact_number', 'contact_email', 'delivery_address',
                                        'delivery_lat', 'delivery_lng', 'delivery_instructions')) = 7
            then 'OK' else 'MISSING' end
union all
select 'one place_order', case when (select count(*) from pg_proc where proname = 'place_order') = 1 then 'OK' else 'CHECK' end
union all
select 'notifications RLS', case when (select relrowsecurity from pg_class where oid = 'public.notifications'::regclass) then 'OK' else 'MISSING' end
union all
select 'notify trigger', case when exists (select 1 from pg_trigger where tgname = 'orders_notify_buyer') then 'OK' else 'MISSING' end
union all
select 'realtime for notifications',
       case when exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications')
            then 'OK' else 'OFF (bell still refreshes when opened)' end;
