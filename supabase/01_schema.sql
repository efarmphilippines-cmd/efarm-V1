-- =====================================================================
-- eFarm: Local Online Market Platform — database (Phase 4)
-- Run ONCE in Supabase: SQL Editor > New query > paste everything > Run.
--
-- Tables follow the approved ERD and Data Dictionary, plus the additions
-- accepted in decision D3 (marked "D3"). Passwords are NOT stored here:
-- Supabase Auth keeps them safely hashed in its own auth schema.
--
-- Security model (Row Level Security on every table):
--   * Buyers and farmers can only see and change their own data.
--   * Nobody can make themselves an admin or approve themselves.
--   * Orders are created only by place_order(), which checks stock and
--     calculates every price inside the database.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. PROFILES (the ERD "USERS" table, linked to Supabase Auth)
-- ---------------------------------------------------------------------
create table public.profiles (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  full_name       text not null check (char_length(full_name) between 2 and 100),
  email           text not null,
  user_role       text not null default 'buyer'
                  check (user_role in ('buyer', 'farmer', 'admin')),
  account_status  text not null default 'active'                       -- D3
                  check (account_status in ('pending', 'active', 'rejected', 'suspended')),
  contact_number  text check (contact_number is null or contact_number ~ '^(09\d{9}|\+639\d{9})$'),
  address         text,
  farm_name       text,                                                 -- D3
  farm_location   text,                                                 -- D3
  bio             text,                                                 -- D3
  created_at      timestamptz not null default now()                    -- D3
);

comment on table public.profiles is 'eFarm users (ERD: USERS). Passwords live in Supabase Auth, never here.';


-- Helper checks used by the security rules below.
-- "security definer" lets them read profiles without being blocked by RLS.
create function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and user_role = 'admin' and account_status = 'active'
  );
$$;

create function public.is_active_farmer()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and user_role = 'farmer' and account_status = 'active'
  );
$$;


-- When someone signs up, create their profile automatically.
-- Only "buyer" or "farmer" can be requested. Anything else (including "admin")
-- becomes "buyer". Farmers start as "pending" until an admin approves them (D2).
create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  requested_role text := coalesce(new.raw_user_meta_data ->> 'role', 'buyer');
  phone text := nullif(regexp_replace(coalesce(new.raw_user_meta_data ->> 'contact_number', ''), '[\s-]', '', 'g'), '');
begin
  if requested_role not in ('buyer', 'farmer') then
    requested_role := 'buyer';
  end if;

  insert into public.profiles (user_id, full_name, email, user_role, account_status, contact_number, farm_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'New user'),
    new.email,
    requested_role,
    case when requested_role = 'farmer' then 'pending' else 'active' end,
    case when phone ~ '^(09\d{9}|\+639\d{9})$' then phone else null end,
    case when requested_role = 'farmer' then nullif(trim(new.raw_user_meta_data ->> 'farm_name'), '') else null end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- Users may edit their own name, phone, address and farm details,
-- but never their own role, approval status or email.
create function public.protect_profile_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
  -- The Supabase dashboard / SQL Editor (database owner) is trusted.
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

  -- An admin cannot remove their own admin access by accident.
  if new.user_id = auth.uid() and old.user_role = 'admin'
     and (new.user_role <> 'admin' or new.account_status <> 'active') then
    raise exception 'Admins cannot downgrade their own account.';
  end if;

  return new;
end;
$$;

create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();


-- ---------------------------------------------------------------------
-- 2. CATEGORIES (the 4 crops in scope, Delimitation 6)
-- ---------------------------------------------------------------------
create table public.categories (
  category_id    int generated always as identity primary key,
  category_name  text not null unique,
  slug           text not null unique
);

insert into public.categories (category_name, slug) values
  ('Palay', 'palay'),
  ('Monggo', 'monggo'),
  ('Mani', 'mani'),
  ('Mais', 'mais');


-- ---------------------------------------------------------------------
-- 3. PRODUCTS
-- ---------------------------------------------------------------------
create table public.products (
  product_id              bigint generated always as identity primary key,
  user_id                 uuid not null references public.profiles (user_id) on delete cascade,
  category_id             int not null references public.categories (category_id),
  product_name            text not null check (char_length(product_name) between 2 and 120),
  description             text,
  price                   numeric(10, 2) not null check (price > 0),
  suggested_price         numeric(10, 2) check (suggested_price is null or suggested_price > 0),
  unit                    text not null default 'kg' check (unit in ('kg', 'sack', 'cavan')),   -- D3
  stock                   integer not null default 0 check (stock >= 0),
  image_url               text,
  harvest_season          text,
  expected_harvest_start  date,                                                                 -- D3
  expected_harvest_end    date,                                                                 -- D3
  produce_condition       text not null default 'Normal' check (produce_condition in ('Normal', 'Ugly')),
  discount_percentage     numeric(5, 2) not null default 0 check (discount_percentage between 0 and 90),
  is_active               boolean not null default true,                                        -- D3
  created_at              timestamptz not null default now(),                                   -- D3
  updated_at              timestamptz not null default now(),                                   -- D3
  constraint harvest_dates_in_order
    check (expected_harvest_end is null or expected_harvest_start is null
           or expected_harvest_end >= expected_harvest_start),
  constraint discount_only_for_ugly
    check (produce_condition = 'Ugly' or discount_percentage = 0)
);

create index products_category_idx on public.products (category_id);
create index products_owner_idx on public.products (user_id);

-- Keep updated_at correct automatically
create function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger products_touch_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();

-- The price a buyer actually pays (Ugly Produce discount applied, rounded to centavos)
create function public.final_price(p public.products)
returns numeric
language sql stable set search_path = public
as $$
  select round(p.price * (1 - p.discount_percentage / 100), 2);
$$;


-- ---------------------------------------------------------------------
-- 4. ORDERS and ORDER_ITEMS
-- One order per farmer, so each farmer manages only their own orders.
-- ---------------------------------------------------------------------
create table public.orders (
  order_id         bigint generated always as identity primary key,
  buyer_id         uuid not null references public.profiles (user_id),
  farmer_id        uuid not null references public.profiles (user_id),                       -- D3
  order_date       timestamptz not null default now(),
  total_amount     numeric(12, 2) not null default 0 check (total_amount >= 0),
  payment_method   text not null check (payment_method in ('COD', 'GCash')),
  payment_status   text not null default 'Unpaid' check (payment_status in ('Unpaid', 'Paid')), -- D3
  gcash_reference  text,                                                                        -- D3
  delivery_option  text not null check (delivery_option in ('Pickup', 'Farmer delivery')),     -- D3
  order_status     text not null default 'Pending'
                   check (order_status in ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
  notes            text check (notes is null or char_length(notes) <= 500),                     -- D3
  constraint gcash_reference_only_for_gcash
    check (payment_method = 'GCash' or gcash_reference is null)
);

create index orders_buyer_idx on public.orders (buyer_id);
create index orders_farmer_idx on public.orders (farmer_id);

create table public.order_items (
  order_item_id  bigint generated always as identity primary key,
  order_id       bigint not null references public.orders (order_id) on delete cascade,
  product_id     bigint not null references public.products (product_id) on delete restrict,
  quantity       integer not null check (quantity > 0),
  unit_price     numeric(10, 2) not null check (unit_price > 0),                               -- D3
  subtotal       numeric(12, 2) not null check (subtotal >= 0)
);

create index order_items_order_idx on public.order_items (order_id);


-- ---------------------------------------------------------------------
-- 5. MARKET_PRICES (entered by an admin, always with a source — D6)
-- ---------------------------------------------------------------------
create table public.market_prices (
  market_price_id       bigint generated always as identity primary key,
  category_id           int not null references public.categories (category_id),           -- D3 (was product_id)
  market_average_price  numeric(10, 2) not null check (market_average_price > 0),
  unit                  text not null default 'kg' check (unit in ('kg', 'sack', 'cavan')),
  location              text not null default 'San Fabian, Pangasinan',
  date_recorded         date not null default current_date,
  demand_level          text not null check (demand_level in ('Low', 'Medium', 'High')),
  supply_level          text not null check (supply_level in ('Low', 'Medium', 'High')),
  source                text not null check (char_length(trim(source)) >= 3),               -- D3
  is_demo               boolean not null default false,                                     -- D3
  recorded_by           uuid references public.profiles (user_id) default auth.uid(),
  created_at            timestamptz not null default now()
);

create index market_prices_category_date_idx on public.market_prices (category_id, date_recorded desc);


-- ---------------------------------------------------------------------
-- 6. APPROVED FARMERS (public information only)
-- Product cards and the Farmers page show who grew the food, but never a
-- farmer's email or phone number. These two functions expose only safe fields.
-- ---------------------------------------------------------------------
create function public.is_approved_farmer(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where user_id = p_user_id and user_role = 'farmer' and account_status = 'active'
  );
$$;

-- Called from the website with: supabase.rpc('farmer_directory')
create function public.farmer_directory()
returns table (user_id uuid, full_name text, farm_name text, farm_location text, bio text)
language sql stable security definer set search_path = public
as $$
  select p.user_id, p.full_name, p.farm_name, p.farm_location, p.bio
  from public.profiles p
  where p.user_role = 'farmer' and p.account_status = 'active'
  order by p.full_name;
$$;


-- ---------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.categories    enable row level security;
alter table public.products      enable row level security;
alter table public.orders        enable row level security;
alter table public.order_items   enable row level security;
alter table public.market_prices enable row level security;

-- PROFILES: you see yourself; admins see everyone; buyers and farmers see
-- each other only when they share an order (needed for delivery and contact).
create policy "profiles: read own, admin, or order partner"
  on public.profiles for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.orders o
      where (o.buyer_id = auth.uid() and o.farmer_id = profiles.user_id)
         or (o.farmer_id = auth.uid() and o.buyer_id = profiles.user_id)
    )
  );

create policy "profiles: update own or admin"
  on public.profiles for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
-- (No insert policy: profiles are created only by the sign-up trigger.)
-- (No delete policy: accounts are suspended, not deleted.)

-- CATEGORIES: everyone can read; only admins change them.
create policy "categories: anyone can read"
  on public.categories for select to anon, authenticated
  using (true);

create policy "categories: admin can change"
  on public.categories for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- PRODUCTS: everyone sees active products of approved farmers;
-- farmers see and manage their own; admins see and manage all.
create policy "products: read active, own, or admin"
  on public.products for select to anon, authenticated
  using (
    (is_active and public.is_approved_farmer(user_id))
    or user_id = auth.uid()
    or public.is_admin()
  );

create policy "products: approved farmers add their own"
  on public.products for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_farmer());

create policy "products: owner farmer or admin can edit"
  on public.products for update to authenticated
  using ((user_id = auth.uid() and public.is_active_farmer()) or public.is_admin())
  with check ((user_id = auth.uid() and public.is_active_farmer()) or public.is_admin());

create policy "products: owner farmer or admin can delete"
  on public.products for delete to authenticated
  using ((user_id = auth.uid() and public.is_active_farmer()) or public.is_admin());

-- ORDERS and ORDER_ITEMS: read only your own (as buyer or farmer) or as admin.
-- There are NO insert/update policies: orders change only through the
-- functions in section 8, which apply the business rules.
create policy "orders: buyer, farmer or admin can read"
  on public.orders for select to authenticated
  using (buyer_id = auth.uid() or farmer_id = auth.uid() or public.is_admin());

create policy "order items: read if you can read the order"
  on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.order_id = order_items.order_id
      and (o.buyer_id = auth.uid() or o.farmer_id = auth.uid() or public.is_admin())
  ));

-- MARKET PRICES: everyone can read; only admins add or change them.
create policy "market prices: anyone can read"
  on public.market_prices for select to anon, authenticated
  using (true);

create policy "market prices: admin can change"
  on public.market_prices for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());


-- ---------------------------------------------------------------------
-- 8. ORDER FUNCTIONS (all business rules live in the database)
-- ---------------------------------------------------------------------

-- place_order: called by the Checkout page.
--   p_items: [{"product_id": 1, "quantity": 2}, ...]
-- Locks the products, checks stock, uses prices FROM THE DATABASE (never from
-- the browser), reduces stock, and creates one order per farmer.
-- Returns the new order ids.
create function public.place_order(
  p_items            jsonb,
  p_payment_method   text,
  p_delivery_option  text,
  p_gcash_reference  text default null,
  p_notes            text default null
)
returns setof bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_buyer      uuid := auth.uid();
  v_ref        text := nullif(trim(coalesce(p_gcash_reference, '')), '');
  v_item       record;
  v_product    public.products;
  v_price      numeric(10, 2);
  v_farmer     uuid;
  v_order_id   bigint;
  v_order_ids  bigint[] := '{}';
begin
  -- Who is ordering?
  if v_buyer is null then
    raise exception 'Please log in first.';
  end if;
  if not exists (select 1 from profiles where user_id = v_buyer and user_role = 'buyer' and account_status = 'active') then
    raise exception 'Only active buyer accounts can place orders.';
  end if;

  -- Payment and delivery choices
  if p_payment_method not in ('COD', 'GCash') then
    raise exception 'Choose Cash on Delivery or GCash.';
  end if;
  if p_payment_method = 'GCash' and (v_ref is null or v_ref !~ '^[0-9A-Za-z-]{6,30}$') then
    raise exception 'Enter the GCash reference number from your GCash receipt.';
  end if;
  if p_payment_method = 'COD' then
    v_ref := null;
  end if;
  if p_delivery_option not in ('Pickup', 'Farmer delivery') then
    raise exception 'Choose Pickup or Farmer delivery.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;

  -- Go through the cart, merged per product, in a fixed order (avoids deadlocks)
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

    -- Lock this product row until the order is saved
    select * into v_product from products where product_id = v_item.product_id for update;

    if not found or not v_product.is_active
       or not public.is_approved_farmer(v_product.user_id) then
      raise exception 'A product in your cart is no longer available.';
    end if;
    if v_product.stock < v_item.quantity then
      raise exception 'Only % % of % left.', v_product.stock, v_product.unit, v_product.product_name;
    end if;

    v_price := public.final_price(v_product);
    v_farmer := v_product.user_id;

    -- One order per farmer
    select o.order_id into v_order_id
    from orders o
    where o.order_id = any (v_order_ids) and o.farmer_id = v_farmer;

    if v_order_id is null then
      insert into orders (buyer_id, farmer_id, payment_method, gcash_reference, delivery_option, notes)
      values (v_buyer, v_farmer, p_payment_method, v_ref, p_delivery_option, nullif(trim(coalesce(p_notes, '')), ''))
      returning order_id into v_order_id;
      v_order_ids := v_order_ids || v_order_id;
    end if;

    insert into order_items (order_id, product_id, quantity, unit_price, subtotal)
    values (v_order_id, v_product.product_id, v_item.quantity, v_price, v_price * v_item.quantity);

    update products set stock = stock - v_item.quantity where product_id = v_product.product_id;
    v_order_id := null;
  end loop;

  -- Totals are added up from the saved items
  update orders o
  set total_amount = (select coalesce(sum(subtotal), 0) from order_items i where i.order_id = o.order_id)
  where o.order_id = any (v_order_ids);

  return query select unnest(v_order_ids);
end;
$$;


-- update_order_status: who may move an order to which status.
--   Farmer (owner): Pending -> Confirmed -> Completed, or Pending/Confirmed -> Cancelled
--   Buyer:          Pending -> Cancelled
--   Admin:          any of the moves above
-- Cancelling puts the stock back.
create function public.update_order_status(p_order_id bigint, p_status text)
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
              or (v_order.order_status = 'Confirmed' and p_status in ('Completed', 'Cancelled'));
  elsif v_order.buyer_id = v_me then
    v_allowed := v_order.order_status = 'Pending' and p_status = 'Cancelled';
  else
    raise exception 'Order not found.';
  end if;

  if not v_allowed then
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


-- set_payment_status: the farmer (or an admin) marks an order Paid / Unpaid
-- after checking the cash or the GCash reference. eFarm only RECORDS payments.
create function public.set_payment_status(p_order_id bigint, p_status text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_status not in ('Unpaid', 'Paid') then
    raise exception 'Payment status must be Unpaid or Paid.';
  end if;

  update orders
  set payment_status = p_status
  where order_id = p_order_id
    and order_status <> 'Cancelled'
    and (farmer_id = auth.uid() or public.is_admin());

  if not found then
    raise exception 'Order not found or cannot be changed.';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 9. PERMISSIONS for the website's logged-out (anon) and logged-in
--    (authenticated) visitors. RLS above still decides which ROWS they get.
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.categories, public.products, public.market_prices to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant insert, update, delete on public.products to authenticated;
grant insert, update, delete on public.categories, public.market_prices to authenticated;
grant select on public.orders, public.order_items to authenticated;

-- Functions: only logged-in users may call the order functions.
revoke execute on function public.place_order(jsonb, text, text, text, text) from public, anon;
revoke execute on function public.update_order_status(bigint, text) from public, anon;
revoke execute on function public.set_payment_status(bigint, text) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.place_order(jsonb, text, text, text, text) to authenticated;
grant execute on function public.update_order_status(bigint, text) to authenticated;
grant execute on function public.set_payment_status(bigint, text) to authenticated;
grant execute on function public.final_price(public.products) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_active_farmer() to anon, authenticated;
grant execute on function public.is_approved_farmer(uuid) to anon, authenticated;
grant execute on function public.farmer_directory() to anon, authenticated;


-- ---------------------------------------------------------------------
-- 10. PRODUCT IMAGES (Supabase Storage)
-- Anyone can view images. Only approved farmers can upload, and only into
-- their own folder ("<their user id>/photo.jpg"). Admins can manage all.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy "product images: farmers upload to own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-images'
    and (((storage.foldername(name))[1] = auth.uid()::text and public.is_active_farmer())
         or public.is_admin())
  );

create policy "product images: farmers change own files"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'product-images'
    and (((storage.foldername(name))[1] = auth.uid()::text and public.is_active_farmer())
         or public.is_admin())
  );

create policy "product images: farmers delete own files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'product-images'
    and (((storage.foldername(name))[1] = auth.uid()::text and public.is_active_farmer())
         or public.is_admin())
  );

-- Done. Check: Table Editor should now list 6 tables, each marked "RLS enabled".
