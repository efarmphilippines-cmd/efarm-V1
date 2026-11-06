-- =====================================================================
-- eFarm 17: Product ratings and reviews.
-- Run AFTER 16. Safe to run more than once. Nothing is deleted.
--
--  * A buyer can rate each product of an order ONLY after the order is Completed
--    (the buyer confirmed receiving it, an admin closed it, or it completed automatically).
--  * One review per product line of an order: 1–5 stars (required), optional quality and
--    packaging stars (1–5) and an optional comment (up to 1000 characters).
--  * The buyer can edit their own review for 30 days after posting it.
--  * Admins can HIDE a review (reason required, recorded in the audit log) or show it again.
--    Admins can never change the stars or the words: there is no function for that.
--  * The public sees only visible reviews, with the reviewer shown as first name + initial
--    (e.g. "Ana R."). Buyer IDs, order numbers and contact details are never shown publicly.
--  * Notifications: the farmer is told about every new review; admins are told about 1–2 star
--    reviews; the buyer is told if their review is hidden (with the reason) or shown again.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLE
-- ---------------------------------------------------------------------
create table if not exists public.product_reviews (
  review_id         bigint generated always as identity primary key,
  order_item_id     bigint not null unique references public.order_items (order_item_id) on delete cascade,
  order_id          bigint not null references public.orders (order_id) on delete cascade,
  product_id        bigint not null references public.products (product_id) on delete cascade,
  farmer_id         uuid not null references public.profiles (user_id) on delete cascade,
  buyer_id          uuid not null references public.profiles (user_id) on delete cascade,
  reviewer_name     text not null check (char_length(reviewer_name) between 1 and 60),
  rating            smallint not null check (rating between 1 and 5),
  quality_rating    smallint check (quality_rating between 1 and 5),
  packaging_rating  smallint check (packaging_rating between 1 and 5),
  comment           text check (comment is null or char_length(comment) <= 1000),
  is_hidden         boolean not null default false,
  hidden_reason     text check (hidden_reason is null or char_length(hidden_reason) <= 300),
  hidden_by         uuid references public.profiles (user_id) on delete set null,
  hidden_at         timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz
);

create index if not exists product_reviews_product_idx on public.product_reviews (product_id, created_at desc);
create index if not exists product_reviews_farmer_idx on public.product_reviews (farmer_id);
create index if not exists product_reviews_buyer_idx on public.product_reviews (buyer_id);

alter table public.product_reviews enable row level security;

-- The full row (with hidden reviews and the hiding reason) is only for the buyer who wrote it and admins.
drop policy if exists "reviews: own or admin can read" on public.product_reviews;
create policy "reviews: own or admin can read"
  on public.product_reviews for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());

-- Nobody writes the table directly: only submit_review and admin_hide_review below.
revoke all on public.product_reviews from anon, authenticated;
grant select on public.product_reviews to authenticated;

-- ---------------------------------------------------------------------
-- 2. PUBLIC VIEWS (visible reviews only, safe columns only)
--    These views run with the owner's rights on purpose, so visitors can read visible reviews
--    without being able to read the table (buyer_id, order_id, hidden reviews stay private).
-- ---------------------------------------------------------------------
create or replace view public.public_reviews as
  select review_id, product_id, farmer_id, reviewer_name, rating, quality_rating, packaging_rating,
         comment, created_at, updated_at
  from public.product_reviews
  where not is_hidden;

create or replace view public.product_rating_summary as
  select product_id,
         count(*)::int                                  as review_count,
         round(avg(rating), 1)                          as avg_rating,
         round(avg(quality_rating), 1)                  as avg_quality,
         round(avg(packaging_rating), 1)                as avg_packaging,
         count(*) filter (where rating = 5)::int        as stars_5,
         count(*) filter (where rating = 4)::int        as stars_4,
         count(*) filter (where rating = 3)::int        as stars_3,
         count(*) filter (where rating = 2)::int        as stars_2,
         count(*) filter (where rating = 1)::int        as stars_1
  from public.product_reviews
  where not is_hidden
  group by product_id;

create or replace view public.farmer_rating_summary as
  select farmer_id, count(*)::int as review_count, round(avg(rating), 1) as avg_rating
  from public.product_reviews
  where not is_hidden
  group by farmer_id;

revoke all on public.public_reviews, public.product_rating_summary, public.farmer_rating_summary from anon, authenticated;
grant select on public.public_reviews, public.product_rating_summary, public.farmer_rating_summary to anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. NOTIFICATION KINDS + AUDIT ACTIONS (lists repeat every earlier kind)
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('payment_paid', 'order_confirmed',
                  'new_order', 'gcash_reference', 'farmer_payment_paid', 'order_cancelled',
                  'order_placed', 'payment_submitted', 'payment_rejected', 'payment_undone',
                  'order_completed', 'buyer_order_cancelled', 'payment_updated',          -- 12
                  'account_approved', 'account_rejected',                                  -- 13
                  'order_ready',                                                           -- 14
                  'report_update',                                                         -- 15
                  'order_out_for_delivery', 'order_handed_over', 'order_received',         -- 16
                  'new_review', 'review_hidden', 'review_shown'));                         -- 17

alter table public.admin_notifications drop constraint if exists admin_notifications_kind_check;
alter table public.admin_notifications add constraint admin_notifications_kind_check
  check (kind in ('new_consumer', 'new_farmer', 'new_order', 'order_paid', 'order_cancelled',  -- 10
                  'payment_rejected',                                                           -- 12
                  'verification_submitted', 'farmer_reviewed',                                  -- 13
                  'report_submitted',                                                           -- 15
                  'low_review'));                                                               -- 17

alter table public.admin_notifications add column if not exists review_id bigint references public.product_reviews (review_id) on delete set null;

alter table public.admin_audit_log drop constraint if exists admin_audit_log_action_check;
alter table public.admin_audit_log add constraint admin_audit_log_action_check
  check (action in ('deactivated', 'reactivated', 'deleted', 'anonymized',   -- 10
                    'farmer_approved', 'farmer_rejected', 'viewed_id',       -- 13
                    'review_hidden', 'review_shown'));                       -- 17

-- ---------------------------------------------------------------------
-- 4. BUYER: post or edit a review
-- ---------------------------------------------------------------------
-- small helper for the admin message (full name is fine inside the admin panel)
create or replace function public.review_buyer_name(p_user uuid)
returns text
language sql stable security definer set search_path = public
as $$ select coalesce((select full_name from profiles where user_id = p_user), 'A buyer'); $$;

revoke execute on function public.review_buyer_name(uuid) from public, anon, authenticated;

create or replace function public.submit_review(p_order_item_id bigint, p_rating int,
                                                p_quality int default null, p_packaging int default null,
                                                p_comment text default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_me       uuid := auth.uid();
  v_item     record;
  v_old      product_reviews%rowtype;
  v_id       bigint;
  v_comment  text := nullif(btrim(coalesce(p_comment, '')), '');
  v_name     text;
  v_full     text;
  v_when     timestamptz := now();
begin
  if not public.is_active_buyer() then
    raise exception 'Only buyer accounts can rate products.';
  end if;
  select i.order_item_id, i.order_id, i.product_id, o.farmer_id, o.order_status, p.product_name
    into v_item
  from order_items i
  join orders o on o.order_id = i.order_id
  join products p on p.product_id = i.product_id
  where i.order_item_id = p_order_item_id and o.buyer_id = v_me;
  if not found then
    raise exception 'You can only rate products from your own orders.';
  end if;
  if v_item.order_status <> 'Completed' then
    raise exception 'You can rate this product after the order is completed (after you confirm receiving it).';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars.';
  end if;
  if (p_quality is not null and p_quality not between 1 and 5) or (p_packaging is not null and p_packaging not between 1 and 5) then
    raise exception 'Quality and packaging ratings must be 1 to 5 stars.';
  end if;
  if v_comment is not null and char_length(v_comment) > 1000 then
    raise exception 'The comment can be at most 1000 characters.';
  end if;

  select * into v_old from product_reviews where order_item_id = p_order_item_id for update;
  if found then
    if v_old.is_hidden then
      raise exception 'This review was hidden by eFarm and can no longer be edited.';
    end if;
    if v_old.created_at < v_when - interval '30 days' then
      raise exception 'Reviews can be edited for 30 days after posting.';
    end if;
    update product_reviews
    set rating = p_rating, quality_rating = p_quality, packaging_rating = p_packaging,
        comment = v_comment, updated_at = v_when
    where review_id = v_old.review_id;
    v_id := v_old.review_id;
  else
    -- Public name: first word of the full name + initial of the last word ("Ana Reyes" → "Ana R.")
    v_full := btrim(coalesce((select full_name from profiles where user_id = v_me), ''));
    v_name := coalesce(nullif(split_part(v_full, ' ', 1), ''), 'Buyer');
    if position(' ' in v_full) > 0 then
      v_name := v_name || ' ' || upper(left(regexp_replace(v_full, '^.*\s', ''), 1)) || '.';
    end if;
    insert into product_reviews (order_item_id, order_id, product_id, farmer_id, buyer_id, reviewer_name,
                                 rating, quality_rating, packaging_rating, comment)
    values (p_order_item_id, v_item.order_id, v_item.product_id, v_item.farmer_id, v_me, left(v_name, 60),
            p_rating, p_quality, p_packaging, v_comment)
    returning review_id into v_id;

    perform add_notification(v_item.farmer_id, v_item.order_id, 'new_review',
      v_name || ' rated ' || v_item.product_name || ' ' || p_rating || ' out of 5 stars'
      || coalesce(': "' || left(v_comment, 120) || case when char_length(v_comment) > 120 then '…' else '' end || '"', '.'),
      'new_review:' || v_id, '/product?id=' || v_item.product_id || '&focus=reviews');
  end if;

  -- Admins: a new 1–2 star review, or an edit that brings a review down to 1–2 stars
  if p_rating <= 2 and (v_old.review_id is null or v_old.rating > 2) then
    perform notify_admins('low_review',
      review_buyer_name(v_me) || ' gave ' || v_item.product_name || ' ' || p_rating || ' star' || case when p_rating = 1 then '' else 's' end
      || ' (Order #' || public.order_no(v_item.order_id) || ').',
      v_item.order_id, v_me, 'low_review:' || v_id || ':' || (extract(epoch from v_when) * 1000000)::bigint);
    update admin_notifications set review_id = v_id where event_key = 'low_review:' || v_id || ':' || (extract(epoch from v_when) * 1000000)::bigint;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.submit_review(bigint, int, int, int, text) from public, anon;
grant execute on function public.submit_review(bigint, int, int, int, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. ADMIN: hide or show a review (never edit it)
-- ---------------------------------------------------------------------
create or replace function public.admin_hide_review(p_review_id bigint, p_hidden boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r       product_reviews%rowtype;
  v_reason  text := nullif(btrim(coalesce(p_reason, '')), '');
  v_when    timestamptz := now();
  v_pname   text;
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can hide reviews.';
  end if;
  select * into v_r from product_reviews where review_id = p_review_id for update;
  if not found then
    raise exception 'Review not found.';
  end if;
  if p_hidden and (v_reason is null or char_length(v_reason) < 5) then
    raise exception 'Please give a reason for hiding the review (at least 5 characters).';
  end if;
  if v_reason is not null and char_length(v_reason) > 300 then
    raise exception 'The reason can be at most 300 characters.';
  end if;
  if v_r.is_hidden = p_hidden then
    return; -- nothing to change
  end if;

  update product_reviews
  set is_hidden = p_hidden,
      hidden_reason = case when p_hidden then v_reason else null end,
      hidden_by = case when p_hidden then auth.uid() else null end,
      hidden_at = case when p_hidden then v_when else null end
  where review_id = p_review_id;

  insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name, reason)
  values (auth.uid(), (select full_name from profiles where user_id = auth.uid()),
          case when p_hidden then 'review_hidden' else 'review_shown' end,
          v_r.buyer_id, 'buyer', v_r.reviewer_name,
          left('Review #' || p_review_id || coalesce(': ' || v_reason, ''), 300));

  v_pname := (select product_name from products where product_id = v_r.product_id);
  perform add_notification(v_r.buyer_id, v_r.order_id,
    case when p_hidden then 'review_hidden' else 'review_shown' end,
    case when p_hidden
      then 'Your review of ' || coalesce(v_pname, 'a product') || ' was hidden by eFarm. Reason: ' || v_reason
      else 'Your review of ' || coalesce(v_pname, 'a product') || ' is visible again.' end,
    'review_vis:' || p_review_id || ':' || (extract(epoch from v_when) * 1000000)::bigint,
    '/orders/view?id=' || v_r.order_id || '&focus=reviews');
end;
$$;

revoke execute on function public.admin_hide_review(bigint, boolean, text) from public, anon;
grant execute on function public.admin_hide_review(bigint, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'reviews table + RLS' as item,
       case when (select relrowsecurity from pg_class where oid = 'public.product_reviews'::regclass) then 'OK' else 'MISSING' end as status
union all
select 'public views',
       case when to_regclass('public.public_reviews') is not null and to_regclass('public.product_rating_summary') is not null
                 and to_regclass('public.farmer_rating_summary') is not null then 'OK' else 'MISSING' end
union all
select 'submit_review + admin_hide_review',
       case when to_regprocedure('public.submit_review(bigint,int,int,int,text)') is not null
                 and to_regprocedure('public.admin_hide_review(bigint,boolean,text)') is not null then 'OK' else 'MISSING' end;
