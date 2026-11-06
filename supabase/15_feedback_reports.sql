-- =====================================================================
-- eFarm 15: Feedback and Reports (buyers → eFarm admins).
-- Run AFTER 14. Safe to run more than once. Nothing is deleted.
--
--  * Buyers (decision D7: buyers only) send feedback or report a problem with an order, a payment,
--    a product or a farmer, with up to 3 optional photos (private bucket 'report-files').
--  * Buyers see ONLY their own reports and the admin's reply. Internal admin notes live in a
--    separate table (report_notes) that buyers can never read.
--  * Admins set the status (Pending, Under Review, Resolved, Rejected), reply to the buyer and add notes.
--    The buyer is notified when the status or the reply changes; admins are notified of new reports.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------
create table if not exists public.feedback_reports (
  report_id    bigint generated always as identity primary key,
  buyer_id     uuid not null references public.profiles (user_id) on delete cascade,
  category     text not null check (category in ('feedback', 'order', 'payment', 'product', 'farmer')),
  subject      text not null check (char_length(subject) between 3 and 100),
  description  text not null check (char_length(description) between 10 and 2000),
  order_id     bigint references public.orders (order_id) on delete set null,
  farmer_id    uuid references public.profiles (user_id) on delete set null,
  product_id   bigint references public.products (product_id) on delete set null,
  attachments  text[] not null default '{}' check (cardinality(attachments) <= 3),
  status       text not null default 'Pending' check (status in ('Pending', 'Under Review', 'Resolved', 'Rejected')),
  admin_reply  text check (admin_reply is null or char_length(admin_reply) <= 1000),
  replied_at   timestamptz,
  handled_by   uuid references public.profiles (user_id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists feedback_reports_buyer_idx on public.feedback_reports (buyer_id, created_at desc);
create index if not exists feedback_reports_status_idx on public.feedback_reports (status, created_at desc);

create table if not exists public.report_notes (
  note_id     bigint generated always as identity primary key,
  report_id   bigint not null references public.feedback_reports (report_id) on delete cascade,
  admin_id    uuid default auth.uid() references public.profiles (user_id) on delete set null,
  admin_name  text,
  body        text not null check (char_length(body) between 2 and 1000),
  created_at  timestamptz not null default now()
);

alter table public.feedback_reports enable row level security;
alter table public.report_notes enable row level security;

drop policy if exists "reports: buyer reads own, admins read all" on public.feedback_reports;
create policy "reports: buyer reads own, admins read all"
  on public.feedback_reports for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());

drop policy if exists "report notes: admins only" on public.report_notes;
create policy "report notes: admins only"
  on public.report_notes for select to authenticated
  using (public.is_admin());

-- Only the functions below write these tables
revoke all on public.feedback_reports, public.report_notes from anon, authenticated;
grant select on public.feedback_reports, public.report_notes to authenticated;

-- ---------------------------------------------------------------------
-- 2. PRIVATE STORAGE FOR PHOTOS
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-files', 'report-files', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_active_buyer()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from profiles where user_id = auth.uid() and user_role = 'buyer' and account_status = 'active');
$$;

grant execute on function public.is_active_buyer() to authenticated;

drop policy if exists "report files: owner or admin can view" on storage.objects;
create policy "report files: owner or admin can view"
  on storage.objects for select to authenticated
  using (bucket_id = 'report-files' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

drop policy if exists "report files: buyer uploads to own folder" on storage.objects;
create policy "report files: buyer uploads to own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'report-files' and (storage.foldername(name))[1] = auth.uid()::text and public.is_active_buyer());

-- A photo that is not attached to a sent report can be removed by its owner (e.g. removed before sending)
drop policy if exists "report files: owner removes unsent photos" on storage.objects;
create policy "report files: owner removes unsent photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'report-files' and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.feedback_reports r where storage.objects.name = any (r.attachments)));

-- ---------------------------------------------------------------------
-- 3. NOTIFICATION KINDS
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('payment_paid', 'order_confirmed',
                  'new_order', 'gcash_reference', 'farmer_payment_paid', 'order_cancelled',
                  'order_placed', 'payment_submitted', 'payment_rejected', 'payment_undone',
                  'order_completed', 'buyer_order_cancelled', 'payment_updated',          -- 12
                  'account_approved', 'account_rejected',                                  -- 13
                  'order_ready',                                                           -- 14
                  'report_update'));                                                       -- 15

alter table public.admin_notifications drop constraint if exists admin_notifications_kind_check;
alter table public.admin_notifications add constraint admin_notifications_kind_check
  check (kind in ('new_consumer', 'new_farmer', 'new_order', 'order_paid', 'order_cancelled',  -- 10
                  'payment_rejected',                                                           -- 12
                  'verification_submitted', 'farmer_reviewed',                                  -- 13
                  'report_submitted'));                                                         -- 15

alter table public.admin_notifications add column if not exists report_id bigint references public.feedback_reports (report_id) on delete set null;

-- ---------------------------------------------------------------------
-- 4. BUYER: send a report
-- ---------------------------------------------------------------------
create or replace function public.submit_report(p_category text, p_subject text, p_description text,
                                                p_order_id bigint default null, p_product_id bigint default null,
                                                p_attachments text[] default '{}')
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_me      uuid := auth.uid();
  v_farmer  uuid;
  v_id      bigint;
  v_path    text;
  v_name    text := (select full_name from profiles where user_id = auth.uid());
  v_label   text;
begin
  if not public.is_active_buyer() then
    raise exception 'Only buyer accounts can send feedback and reports.';
  end if;
  if (select count(*) from feedback_reports where buyer_id = v_me and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You sent several reports in the last hour. Please wait a little before sending another.';
  end if;
  if p_category not in ('feedback', 'order', 'payment', 'product', 'farmer') then
    raise exception 'Choose what your message is about.';
  end if;
  if p_order_id is not null then
    select farmer_id into v_farmer from orders where order_id = p_order_id and buyer_id = v_me;
    if not found then
      raise exception 'You can only report your own orders.';
    end if;
  end if;
  if p_product_id is not null and not exists (select 1 from products where product_id = p_product_id) then
    raise exception 'Unknown product.';
  end if;
  if p_product_id is not null and v_farmer is null then
    v_farmer := (select user_id from products where product_id = p_product_id);
  end if;
  if p_category in ('order', 'payment') and p_order_id is null then
    raise exception 'Choose the order this is about.';
  end if;
  if cardinality(coalesce(p_attachments, '{}')) > 3 then
    raise exception 'You can attach up to 3 photos.';
  end if;
  foreach v_path in array coalesce(p_attachments, '{}') loop
    if v_path not like v_me::text || '/%'
       or not exists (select 1 from storage.objects where bucket_id = 'report-files' and name = v_path) then
      raise exception 'A photo could not be found. Please attach it again.';
    end if;
  end loop;

  insert into feedback_reports (buyer_id, category, subject, description, order_id, farmer_id, product_id, attachments)
  values (v_me, p_category, btrim(p_subject), btrim(p_description), p_order_id, v_farmer, p_product_id, coalesce(p_attachments, '{}'))
  returning report_id into v_id;

  v_label := case p_category when 'feedback' then 'feedback' when 'order' then 'an order problem'
             when 'payment' then 'a payment concern' when 'product' then 'a product problem' else 'a farmer concern' end;
  perform notify_admins('report_submitted',
    coalesce(v_name, 'A buyer') || ' sent ' || v_label || ': "' || left(btrim(p_subject), 60) || '"'
    || coalesce(' (Order #' || public.order_no(p_order_id) || ')', '') || '.',
    p_order_id, v_me, 'report:' || v_id);
  update admin_notifications set report_id = v_id where event_key = 'report:' || v_id;
  return v_id;
end;
$$;

revoke execute on function public.submit_report(text, text, text, bigint, bigint, text[]) from public, anon;
grant execute on function public.submit_report(text, text, text, bigint, bigint, text[]) to authenticated;

-- ---------------------------------------------------------------------
-- 5. ADMIN: status, reply to the buyer, internal notes
-- ---------------------------------------------------------------------
create or replace function public.admin_update_report(p_report_id bigint, p_status text, p_reply text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r      feedback_reports%rowtype;
  v_reply  text := nullif(btrim(coalesce(p_reply, '')), '');
  v_when   timestamptz := now();
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can update reports.';
  end if;
  if p_status not in ('Pending', 'Under Review', 'Resolved', 'Rejected') then
    raise exception 'Unknown status.';
  end if;
  if v_reply is not null and char_length(v_reply) > 1000 then
    raise exception 'The reply can be at most 1000 characters.';
  end if;
  select * into v_r from feedback_reports where report_id = p_report_id for update;
  if not found then
    raise exception 'Report not found.';
  end if;
  if p_status = 'Rejected' and v_reply is null and v_r.admin_reply is null then
    raise exception 'Please tell the buyer why the report was not accepted.';
  end if;

  update feedback_reports
  set status = p_status,
      admin_reply = coalesce(v_reply, admin_reply),
      replied_at = case when v_reply is distinct from v_r.admin_reply and v_reply is not null then v_when else replied_at end,
      handled_by = auth.uid(), updated_at = v_when
  where report_id = p_report_id;

  if p_status is distinct from v_r.status or (v_reply is not null and v_reply is distinct from v_r.admin_reply) then
    perform add_notification(v_r.buyer_id, v_r.order_id, 'report_update',
      'Your report "' || left(v_r.subject, 60) || '" is now ' || p_status || '.'
      || coalesce(' eFarm replied: ' || left(v_reply, 200), ''),
      'report_update:' || p_report_id || ':' || (extract(epoch from v_when) * 1000000)::bigint,
      '/account/reports?open=' || p_report_id);
  end if;
end;
$$;

revoke execute on function public.admin_update_report(bigint, text, text) from public, anon;
grant execute on function public.admin_update_report(bigint, text, text) to authenticated;

create or replace function public.add_report_note(p_report_id bigint, p_body text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can add notes.';
  end if;
  if p_body is null or char_length(btrim(p_body)) < 2 or char_length(p_body) > 1000 then
    raise exception 'Write a note (2 to 1000 characters).';
  end if;
  if not exists (select 1 from feedback_reports where report_id = p_report_id) then
    raise exception 'Report not found.';
  end if;
  insert into report_notes (report_id, admin_id, admin_name, body)
  values (p_report_id, auth.uid(), (select full_name from profiles where user_id = auth.uid()), btrim(p_body));
  update feedback_reports set updated_at = now() where report_id = p_report_id;
end;
$$;

revoke execute on function public.add_report_note(bigint, text) from public, anon;
grant execute on function public.add_report_note(bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'report tables + RLS' as item,
       case when (select relrowsecurity from pg_class where oid = 'public.feedback_reports'::regclass)
             and (select relrowsecurity from pg_class where oid = 'public.report_notes'::regclass) then 'OK' else 'MISSING' end as result
union all
select 'private report-files bucket', case when exists (select 1 from storage.buckets where id = 'report-files' and not public) then 'OK' else 'MISSING' end
union all
select 'report photo rules', case when (select count(*) from pg_policies where policyname like 'report files:%') = 3 then 'OK' else 'MISSING' end
union all
select 'report functions',
       case when (select count(*) from pg_proc where proname in ('submit_report', 'admin_update_report', 'add_report_note')) = 3 then 'OK' else 'MISSING' end;
