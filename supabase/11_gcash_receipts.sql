-- =====================================================================
-- eFarm update 11: farmer GCash details + QR code, buyer payment
-- submission with an optional receipt photo, and e-receipts (sent once).
-- Run ONCE in Supabase: SQL Editor > New query (snippet) > paste > Run
-- (after 10). Safe to run again. Nothing existing is deleted.
--
-- 1. profiles.gcash_number / gcash_name / gcash_qr_path (farmers).
--    No GCash number entered → the website keeps showing the contact number.
--    QR images live in the PRIVATE bucket "gcash-qr": the farmer manages
--    their own folder; buyers who ordered from that farmer (and admins) can view.
-- 2. orders.payment_submitted_at + orders.receipt_path: the buyer's payment
--    details. Receipt photos live in the PRIVATE bucket "payment-receipts"
--    (<buyer id>/<order id>/photo.jpg); only that buyer, the order's farmer and
--    admins can view. submit_payment() saves ONE submission per order (the buyer
--    may correct it until the order is marked Paid). It NEVER marks anything paid:
--    payment_status stays 'Unpaid' until the farmer verifies (set_payment_status).
--    The website shows "For verification" for an unpaid order with a reference.
-- 3. orders.receipt_no (given when the order is first marked Paid) and the
--    e-receipt email state. claim_receipt_email() lets exactly ONE sender at a
--    time take an unsent receipt; finish_receipt_email() records the result.
--    A failed email can be retried and never changes the payment.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. FARMER GCASH DETAILS
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists gcash_number text check (gcash_number is null or gcash_number ~ '^(09\d{9}|\+639\d{9})$'),
  add column if not exists gcash_name text check (gcash_name is null or char_length(gcash_name) between 2 and 80),
  add column if not exists gcash_qr_path text check (gcash_qr_path is null or char_length(gcash_qr_path) <= 200);

comment on column public.profiles.gcash_qr_path is 'Path of the farmer''s GCash QR image in the private gcash-qr bucket (<user id>/...).';

create or replace function public.profiles_check_gcash()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if (new.gcash_number is not null or new.gcash_name is not null or new.gcash_qr_path is not null)
     and new.user_role <> 'farmer' and current_user in ('authenticated', 'anon') then
    raise exception 'Only farmer accounts have GCash payment details.';
  end if;
  if new.gcash_qr_path is not null and split_part(new.gcash_qr_path, '/', 1) <> new.user_id::text then
    raise exception 'The QR code must be in your own folder.';
  end if;
  return new;
end;
$$;

revoke execute on function public.profiles_check_gcash() from public, anon, authenticated;

drop trigger if exists profiles_check_gcash on public.profiles;
create trigger profiles_check_gcash
  before insert or update of gcash_number, gcash_name, gcash_qr_path on public.profiles
  for each row execute function public.profiles_check_gcash();


-- ---------------------------------------------------------------------
-- 2. PRIVATE STORAGE: gcash-qr and payment-receipts
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gcash-qr', 'gcash-qr', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
       ('payment-receipts', 'payment-receipts', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Does the logged-in buyer have an order with this farmer? (for viewing the QR)
create or replace function public.has_order_with(p_farmer text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from orders where buyer_id = auth.uid() and farmer_id::text = p_farmer);
$$;

-- Can the logged-in user see the receipt files of this order? (its buyer, its farmer, admins)
create or replace function public.can_see_order_files(p_order text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select case when p_order ~ '^\d{1,18}$' then exists (
    select 1 from orders where order_id = p_order::bigint
      and (buyer_id = auth.uid() or farmer_id = auth.uid() or public.is_admin())
  ) else false end;
$$;

-- May the logged-in buyer upload a receipt for this order? (own GCash order, still unpaid, not cancelled)
create or replace function public.can_upload_receipt(p_order text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select case when p_order ~ '^\d{1,18}$' then exists (
    select 1 from orders where order_id = p_order::bigint and buyer_id = auth.uid()
      and payment_method = 'GCash' and payment_status = 'Unpaid' and order_status <> 'Cancelled'
  ) else false end;
$$;

grant execute on function public.has_order_with(text) to authenticated;
grant execute on function public.can_see_order_files(text) to authenticated;
grant execute on function public.can_upload_receipt(text) to authenticated;

-- gcash-qr: <farmer id>/<file>
drop policy if exists "gcash qr: farmer, their buyers, admins can view" on storage.objects;
create policy "gcash qr: farmer, their buyers, admins can view"
  on storage.objects for select to authenticated
  using (bucket_id = 'gcash-qr' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.has_order_with((storage.foldername(name))[1])
    or public.is_admin()));

drop policy if exists "gcash qr: farmer uploads own" on storage.objects;
create policy "gcash qr: farmer uploads own"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'gcash-qr' and (storage.foldername(name))[1] = auth.uid()::text
              and exists (select 1 from public.profiles where user_id = auth.uid() and user_role = 'farmer'));

drop policy if exists "gcash qr: farmer changes own" on storage.objects;
create policy "gcash qr: farmer changes own"
  on storage.objects for update to authenticated
  using (bucket_id = 'gcash-qr' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "gcash qr: farmer or admin deletes" on storage.objects;
create policy "gcash qr: farmer or admin deletes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'gcash-qr' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- payment-receipts: <buyer id>/<order id>/<file>
drop policy if exists "receipts: buyer, farmer, admins can view" on storage.objects;
create policy "receipts: buyer, farmer, admins can view"
  on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts' and public.can_see_order_files((storage.foldername(name))[2]));

drop policy if exists "receipts: buyer uploads for own unpaid order" on storage.objects;
create policy "receipts: buyer uploads for own unpaid order"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-receipts' and (storage.foldername(name))[1] = auth.uid()::text
              and public.can_upload_receipt((storage.foldername(name))[2]));

drop policy if exists "receipts: buyer removes own while unpaid, admins" on storage.objects;
create policy "receipts: buyer removes own while unpaid, admins"
  on storage.objects for delete to authenticated
  using (bucket_id = 'payment-receipts' and (
    ((storage.foldername(name))[1] = auth.uid()::text and public.can_upload_receipt((storage.foldername(name))[2]))
    or public.is_admin()));


-- ---------------------------------------------------------------------
-- 3. BUYER PAYMENT SUBMISSION (never marks the order as paid)
-- ---------------------------------------------------------------------
alter table public.orders
  add column if not exists payment_submitted_at timestamptz,
  add column if not exists receipt_path text check (receipt_path is null or char_length(receipt_path) <= 300),
  add column if not exists receipt_no text,
  add column if not exists receipt_email_status text check (receipt_email_status is null or receipt_email_status in ('sending', 'sent', 'failed')),
  add column if not exists receipt_email_claimed_at timestamptz,
  add column if not exists receipt_emailed_at timestamptz,
  add column if not exists receipt_email_error text check (receipt_email_error is null or char_length(receipt_email_error) <= 300);

create unique index if not exists orders_receipt_no_unique on public.orders (receipt_no) where receipt_no is not null;

create or replace function public.submit_payment(p_order_id bigint, p_reference text, p_receipt_path text default null)
returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
  v_ref  text := upper(nullif(btrim(coalesce(p_reference, '')), ''));
  v_path text := nullif(btrim(coalesce(p_receipt_path, '')), '');
  v_when timestamptz := now();
begin
  if v_ref is null or v_ref !~ '^[0-9A-Z-]{6,30}$' then
    raise exception 'Enter the reference number from your GCash receipt (6 to 30 letters or numbers).';
  end if;
  if v_path is not null and v_path not like auth.uid()::text || '/' || p_order_id::text || '/%' then
    raise exception 'The receipt photo does not belong to this order.';
  end if;

  update orders
  set gcash_reference = v_ref,
      receipt_path = v_path,
      payment_submitted_at = v_when
  where order_id = p_order_id
    and buyer_id = auth.uid()
    and payment_method = 'GCash'
    and payment_status = 'Unpaid'          -- after the farmer verified it, it can no longer change
    and order_status <> 'Cancelled';

  if not found then
    raise exception 'Payment details can no longer be sent for this order.';
  end if;
  return v_when;
end;
$$;

revoke execute on function public.submit_payment(bigint, text, text) from public, anon;
grant execute on function public.submit_payment(bigint, text, text) to authenticated;

-- The older function (still used by older screens) also records when the reference was sent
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
  set gcash_reference = v_ref, payment_submitted_at = now()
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


-- ---------------------------------------------------------------------
-- 4. RECEIPT NUMBER (given once, the first time an order is marked Paid)
-- ---------------------------------------------------------------------
create or replace function public.orders_receipt_no()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    -- nobody can type these in from the website
    new.receipt_no := old.receipt_no;
    new.receipt_email_status := old.receipt_email_status;
    new.receipt_email_claimed_at := old.receipt_email_claimed_at;
    new.receipt_emailed_at := old.receipt_emailed_at;
    new.receipt_email_error := old.receipt_email_error;
  end if;
  if new.payment_status = 'Paid' and new.receipt_no is null then
    new.receipt_no := 'EFR-' || to_char(now() at time zone 'Asia/Manila', 'YYYYMMDD') || '-'
                      || lpad(new.order_id::text, greatest(5, char_length(new.order_id::text)), '0');
  end if;
  return new;
end;
$$;

revoke execute on function public.orders_receipt_no() from public, anon, authenticated;

drop trigger if exists orders_receipt_no on public.orders;
create trigger orders_receipt_no
  before update on public.orders
  for each row execute function public.orders_receipt_no();

-- Orders that were already Paid before this update get their receipt number now
update public.orders
set receipt_no = 'EFR-' || to_char(coalesce(paid_at, order_date) at time zone 'Asia/Manila', 'YYYYMMDD') || '-'
                 || lpad(order_id::text, greatest(5, char_length(order_id::text)), '0')
where payment_status = 'Paid' and receipt_no is null;


-- ---------------------------------------------------------------------
-- 5. E-RECEIPT EMAIL — sent at most once
--    claim_receipt_email(): only the order's farmer or an admin, only when Paid,
--    only if not sent yet (a claim older than 2 minutes, or a failed one, can be
--    taken again). Returns everything the email needs, or NULL if there is
--    nothing to send. finish_receipt_email() records "sent" or "failed".
-- ---------------------------------------------------------------------
create or replace function public.claim_receipt_email(p_order_id bigint)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_order orders%rowtype;
begin
  select * into v_order from orders where order_id = p_order_id;
  if not found or not (v_order.farmer_id = auth.uid() or public.is_admin()) then
    raise exception 'Order not found.';
  end if;
  if v_order.payment_status <> 'Paid' then
    raise exception 'An e-receipt is only sent after the order is marked as paid.';
  end if;

  update orders set receipt_email_status = 'sending', receipt_email_claimed_at = now(), receipt_email_error = null
  where order_id = p_order_id and payment_status = 'Paid'
    and (receipt_email_status is null or receipt_email_status = 'failed'
         or (receipt_email_status = 'sending' and receipt_email_claimed_at < now() - interval '2 minutes'));
  if not found then
    return null;  -- already sent, or another click is sending it right now
  end if;

  return (
    select json_build_object(
      'order_id', o.order_id,
      'order_no', 'EF-' || lpad(o.order_id::text, greatest(5, char_length(o.order_id::text)), '0'),
      'receipt_no', o.receipt_no,
      'order_date', o.order_date,
      'paid_at', o.paid_at,
      'buyer_name', coalesce(nullif(o.contact_name, ''), b.full_name),
      'buyer_email', b.email,                       -- the buyer's REGISTERED email
      'farmer_name', f.full_name,
      'farm_name', f.farm_name,
      'delivery_option', o.delivery_option,
      'delivery_address', o.delivery_address,
      'payment_method', o.payment_method,
      'gcash_reference', o.gcash_reference,
      'total_amount', o.total_amount,
      'items', (select json_agg(json_build_object('name', coalesce(p.product_name, 'Product'), 'unit', p.unit,
                                                 'quantity', i.quantity, 'unit_price', i.unit_price, 'subtotal', i.subtotal)
                                order by i.order_item_id)
                from order_items i left join products p on p.product_id = i.product_id
                where i.order_id = o.order_id)
    )
    from orders o join profiles b on b.user_id = o.buyer_id join profiles f on f.user_id = o.farmer_id
    where o.order_id = p_order_id
  );
end;
$$;

create or replace function public.finish_receipt_email(p_order_id bigint, p_ok boolean, p_error text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update orders
  set receipt_email_status = case when p_ok then 'sent' else 'failed' end,
      receipt_emailed_at = case when p_ok then now() else receipt_emailed_at end,
      receipt_email_error = case when p_ok then null else left(coalesce(p_error, 'The email could not be sent.'), 300) end
  where order_id = p_order_id and receipt_email_status = 'sending'
    and (farmer_id = auth.uid() or public.is_admin());
end;
$$;

revoke execute on function public.claim_receipt_email(bigint) from public, anon;
revoke execute on function public.finish_receipt_email(bigint, boolean, text) from public, anon;
grant execute on function public.claim_receipt_email(bigint) to authenticated;
grant execute on function public.finish_receipt_email(bigint, boolean, text) to authenticated;


-- ---------------------------------------------------------------------
-- 6. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'farmer GCash columns' as item,
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'profiles'
                  and column_name in ('gcash_number', 'gcash_name', 'gcash_qr_path')) = 3 then 'OK' else 'MISSING' end as result
union all
select 'order payment + receipt columns',
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders'
                  and column_name in ('payment_submitted_at', 'receipt_path', 'receipt_no', 'receipt_email_status', 'receipt_emailed_at')) = 5 then 'OK' else 'MISSING' end
union all
select 'private buckets',
       case when (select count(*) from storage.buckets where id in ('gcash-qr', 'payment-receipts') and public = false) = 2 then 'OK' else 'MISSING' end
union all
select 'payment + receipt functions',
       case when (select count(*) from pg_proc where proname in ('submit_payment', 'claim_receipt_email', 'finish_receipt_email')) = 3 then 'OK' else 'MISSING' end
union all
select 'receipt number trigger', case when exists (select 1 from pg_trigger where tgname = 'orders_receipt_no') then 'OK' else 'MISSING' end;
