-- =====================================================================
-- eFarm update 04: GCash reference is entered AFTER the order is placed.
-- Why: the buyer only learns which farmer to pay (and the farmer's GCash
-- number) once the order exists. eFarm still only RECORDS the reference;
-- it never connects to GCash or moves money.
-- Run ONCE in Supabase SQL Editor (after 01_schema.sql).
-- =====================================================================

-- 1. place_order: the GCash reference is now optional when ordering
create or replace function public.place_order(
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
  if v_buyer is null then
    raise exception 'Please log in first.';
  end if;
  if not exists (select 1 from profiles where user_id = v_buyer and user_role = 'buyer' and account_status = 'active') then
    raise exception 'Only active buyer accounts can place orders.';
  end if;

  if p_payment_method not in ('COD', 'GCash') then
    raise exception 'Choose Cash on Delivery or GCash.';
  end if;
  if p_payment_method = 'COD' then
    v_ref := null;
  elsif v_ref is not null and v_ref !~ '^[0-9A-Za-z-]{6,30}$' then
    raise exception 'The GCash reference number should be 6 to 30 letters or numbers.';
  end if;
  if p_delivery_option not in ('Pickup', 'Farmer delivery') then
    raise exception 'Choose Pickup or Farmer delivery.';
  end if;
  if p_delivery_option = 'Farmer delivery'
     and not exists (select 1 from profiles where user_id = v_buyer and nullif(trim(coalesce(address, '')), '') is not null) then
    raise exception 'Please add your delivery address first.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;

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

  update orders o
  set total_amount = (select coalesce(sum(subtotal), 0) from order_items i where i.order_id = o.order_id)
  where o.order_id = any (v_order_ids);

  return query select unnest(v_order_ids);
end;
$$;


-- 2. New: the BUYER records the GCash reference after paying the farmer.
--    Only for their own GCash order that is not cancelled and not yet marked Paid.
create or replace function public.set_gcash_reference(p_order_id bigint, p_reference text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_ref text := nullif(trim(coalesce(p_reference, '')), '');
begin
  if v_ref is null or v_ref !~ '^[0-9A-Za-z-]{6,30}$' then
    raise exception 'Enter the reference number from your GCash receipt (6 to 30 letters or numbers).';
  end if;

  update orders
  set gcash_reference = v_ref
  where order_id = p_order_id
    and buyer_id = auth.uid()
    and payment_method = 'GCash'
    and payment_status = 'Unpaid'
    and order_status <> 'Cancelled';

  if not found then
    raise exception 'This order cannot take a GCash reference.';
  end if;
end;
$$;

revoke execute on function public.set_gcash_reference(bigint, text) from public, anon;
grant execute on function public.set_gcash_reference(bigint, text) to authenticated;

-- Done. You should see "Success. No rows returned".
