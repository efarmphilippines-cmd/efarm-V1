-- eFarm step 8.6: Authorized Personnel (admins) can post products FOR a farmer (Specific Objective 3).
-- Run ONCE in Supabase > SQL Editor, AFTER 01 to 05. Safe to run again.
--
-- What changes:
-- 1. products.created_by remembers WHO posted each product (the farmer, or the admin who helped).
--    It is filled in by the database, not by the website, and can never be changed later.
-- 2. The "add product" rule now allows:
--      - an approved farmer adding their OWN product (as before), or
--      - an admin adding a product for an APPROVED farmer (never for buyers, pending or suspended farmers).
--    Editing, hiding and deleting were already allowed for admins (01_schema.sql).
-- Nothing is switched off: row-level security stays on.

-- 1. Who posted the product
alter table public.products
  add column if not exists created_by uuid references public.profiles (user_id) on delete set null;

alter table public.products
  alter column created_by set default auth.uid();

comment on column public.products.created_by is
  'Who posted the product: the farmer, or the admin (Authorized Personnel) who posted it for them. Set by the database.';

-- created_by is always the person who is logged in when the product is added,
-- and it never changes afterwards (nobody can pretend someone else posted it).
create or replace function public.set_product_created_by()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- SQL Editor / dashboard (no logged-in website user): keep what was given
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
  else
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;

drop trigger if exists products_set_created_by on public.products;
create trigger products_set_created_by
  before insert or update on public.products
  for each row execute function public.set_product_created_by();

-- 2. Who may add a product
drop policy if exists "products: approved farmers add their own" on public.products;
drop policy if exists "products: farmer adds own, admin adds for farmer" on public.products;

create policy "products: farmer adds own, admin adds for farmer"
  on public.products for insert to authenticated
  with check (
    (user_id = auth.uid() and public.is_active_farmer())
    or (public.is_admin() and public.is_approved_farmer(user_id))
  );

-- 3. Check (each row should say OK)
select 'created_by column' as item,
       case when exists (select 1 from information_schema.columns
                         where table_schema = 'public' and table_name = 'products' and column_name = 'created_by')
            then 'OK' else 'MISSING' end as result
union all
select 'created_by trigger',
       case when exists (select 1 from pg_trigger where tgname = 'products_set_created_by') then 'OK' else 'MISSING' end
union all
select 'new add-product rule',
       case when exists (select 1 from pg_policies where tablename = 'products'
                         and policyname = 'products: farmer adds own, admin adds for farmer')
            then 'OK' else 'MISSING' end
union all
select 'old add-product rule removed',
       case when not exists (select 1 from pg_policies where tablename = 'products'
                             and policyname = 'products: approved farmers add their own')
            then 'OK' else 'STILL THERE' end
union all
select 'products RLS still on',
       case when (select relrowsecurity from pg_class where oid = 'public.products'::regclass) then 'OK' else 'OFF' end;
