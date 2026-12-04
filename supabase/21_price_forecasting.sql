-- =====================================================================
-- eFarm 21: PREDICTIVE PRICING ADVISORY — historical prices + forecasts
-- =====================================================================
-- Replaces the demo-only basis of the Pricing Advisor with REAL data:
--   * PSA OpenSTAT farmgate prices (PHP/kg, monthly), 27,771 records after cleaning
--   * forecasts from models trained and tested on that data (scripts in ml/)
--
-- Only ADDS five tables. Nothing existing is changed or deleted
-- (market_prices and its 4 demo rows stay as they are).
--
--   price_sources       where the data came from (PSA table, link, licence)
--   price_series        one row per crop variety + location (e.g. Pangasinan · Palay other variety)
--   historical_prices   one row per series + month: the published PSA price
--   price_models        each trained model, its test window and REAL test results
--   price_forecasts     the model's estimates for the next 1–3 months, with an 80% range
--
-- Everyone can READ these tables (they are public statistics). Nobody can write to
-- them from the website: data is loaded only from the SQL editor (21b files).
-- Safe to run more than once.
-- =====================================================================

create table if not exists public.price_sources (
  source_code     text primary key,
  title           text not null,
  publisher       text not null,
  survey          text,
  url             text not null,
  license         text not null,
  latest_update   date,
  retrieved_on    date not null,
  notes           text
);

create table if not exists public.price_series (
  series_id       integer primary key,
  category_id     integer not null references public.categories (category_id),
  psa_commodity   text not null,
  variety         text not null,
  location        text not null,
  location_level  text not null check (location_level in ('National', 'Region', 'Province')),
  region          text,
  unit            text not null default 'kg',
  price_type      text not null default 'Farmgate' check (price_type in ('Farmgate', 'Wholesale', 'Retail')),
  source_code     text not null references public.price_sources (source_code),
  unique (source_code, location, psa_commodity)
);
create index if not exists price_series_cat_loc_idx on public.price_series (category_id, location);

create table if not exists public.historical_prices (
  series_id       integer not null references public.price_series (series_id) on delete cascade,
  period_month    date not null check (extract(day from period_month) = 1),
  price           numeric(10, 2) not null check (price > 0),
  is_preliminary  boolean not null default false,
  primary key (series_id, period_month)          -- the same month can never be imported twice
);

create table if not exists public.price_models (
  model_id          integer primary key,
  category_id       integer not null references public.categories (category_id),
  method            text not null,
  status            text not null check (status in ('active', 'not_used')),
  trained_on        date not null,
  data_until        date not null,
  training_examples integer not null,
  validation_window daterange not null,
  test_window       daterange not null,
  test_results      jsonb not null,            -- MAE / RMSE / MAPE per horizon: model vs. baselines
  improvement_pct   numeric(6, 2),             -- test MAE vs. "last month's price" (positive = better)
  significant       boolean not null,          -- 95% bootstrap interval of the difference excludes 0
  range_factors     jsonb not null,            -- 80% range = estimate x [low, high] per horizon
  description       text not null
);

create table if not exists public.price_forecasts (
  series_id       integer not null references public.price_series (series_id) on delete cascade,
  model_id        integer not null references public.price_models (model_id) on delete cascade,
  origin_month    date not null,               -- last month with a PSA price
  target_month    date not null,
  horizon         smallint not null check (horizon between 1 and 3),
  last_price      numeric(10, 2) not null,
  predicted_price numeric(10, 2) not null check (predicted_price > 0),
  low_price       numeric(10, 2) not null,
  high_price      numeric(10, 2) not null,
  primary key (series_id, model_id, target_month),
  check (low_price <= predicted_price and predicted_price <= high_price)
);

comment on table public.historical_prices is 'Real PSA farmgate prices (OpenSTAT, CC BY). Loaded from the SQL editor only.';
comment on table public.price_forecasts is 'Estimates from price_models, based on historical_prices. Not guaranteed market prices.';

-- ---------------------------------------------------------------------
-- Row level security: public read, no writes from the website
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['price_sources', 'price_series', 'historical_prices', 'price_models', 'price_forecasts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "anyone can read" on public.%I', t);
    execute format('create policy "anyone can read" on public.%I for select to anon, authenticated using (true)', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
      execute format('grant select on public.%I to anon, authenticated', t);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- What the Pricing Advisor reads: latest price + forecasts for one series
-- ---------------------------------------------------------------------
create or replace view public.price_series_latest
with (security_invoker = true) as
select s.series_id, s.category_id, c.category_name, s.variety, s.psa_commodity, s.location, s.location_level, s.region,
       s.unit, s.price_type, s.source_code,
       l.period_month as latest_month, l.price as latest_price, l.is_preliminary as latest_is_preliminary,
       (select count(*) from public.historical_prices h where h.series_id = s.series_id) as months_of_data,
       (select min(period_month) from public.historical_prices h where h.series_id = s.series_id) as first_month,
       exists (select 1 from public.price_forecasts f join public.price_models m using (model_id)
               where f.series_id = s.series_id and m.status = 'active') as has_forecast
from public.price_series s
join public.categories c using (category_id)
left join lateral (select period_month, price, is_preliminary from public.historical_prices h
                   where h.series_id = s.series_id order by period_month desc limit 1) l on true;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant select on public.price_series_latest to anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- CHECK
-- ---------------------------------------------------------------------
select 'tables' as item, count(*)::text as status from information_schema.tables
where table_schema = 'public' and table_name in ('price_sources', 'price_series', 'historical_prices', 'price_models', 'price_forecasts')
union all
select 'RLS on', count(*)::text from pg_class where relname in ('price_sources', 'price_series', 'historical_prices', 'price_models', 'price_forecasts') and relrowsecurity;
