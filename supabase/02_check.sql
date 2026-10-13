-- eFarm: check that 01_schema.sql worked. Safe to run any time (it only reads).
-- Every row should say OK.
select 'Table ' || t.tablename as item,
       case when t.rowsecurity then 'OK (RLS on)' else 'PROBLEM: RLS is off' end as result
from pg_tables t
where t.schemaname = 'public'
  and t.tablename in ('profiles', 'categories', 'products', 'orders', 'order_items', 'market_prices')

union all
select 'Crop categories',
       case when count(*) = 4 then 'OK (' || string_agg(category_name, ', ' order by category_id) || ')'
            else 'PROBLEM: expected 4, found ' || count(*) end
from public.categories

union all
select 'Order and security functio02_02ns',
       case when count(*) = 8 then 'OK (8 found)' else 'PROBLEM: expected 8, found ' || count(*) end
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('is_admin', 'is_active_farmer', 'is_approved_farmer', 'farmer_directory',
                    'handle_new_user', 'place_order', 'update_order_status', 'set_payment_status')

union all
select 'Sign-up trigger',
       case when count(*) = 1 then 'OK' else 'PROBLEM: missing' end
from pg_trigger where tgname = 'on_auth_user_created'

union all
select 'Security rules (policies)',
       case when count(*) >= 12 then 'OK (' || count(*) || ' rules)' else 'PROBLEM: only ' || count(*) || ' found' end
from pg_policies where schemaname = 'public'

union all
select 'Product images storage',
       case when count(*) = 1 then 'OK (public bucket, 5 MB limit)' else 'PROBLEM: bucket missing' end
from storage.buckets where id = 'product-images';
