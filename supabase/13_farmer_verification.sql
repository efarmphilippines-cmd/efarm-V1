-- =====================================================================
-- eFarm 13: farmer verification with a valid government ID.
-- Run AFTER 12. Safe to run more than once. Nothing is deleted.
--
--  * New farmers stay 'pending' (shown as "Pending Verification") until an admin approves them.
--    They upload a valid ID (JPG / PNG / PDF, max 5 MB) after their first login, then submit it.
--  * The ID is stored in the PRIVATE bucket 'farmer-ids'. Only the farmer (their own file)
--    and active admins can open it, through short-lived signed links. Never public.
--  * Admins approve or reject (reason required) with admin_review_farmer(). Every decision and
--    every time an admin opens an ID is written to admin_audit_log.
--  * A pending or rejected farmer can only become Approved when an ID is on file
--    (farmers who were already approved before this file stay approved: decision D2).
--  * The ID stays on file while the account exists (decision D4).
--  * Unapproved farmers still cannot list products or receive orders (existing rules in 01/04).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PROFILE COLUMNS
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists id_document_path  text;
alter table public.profiles add column if not exists id_document_type  text check (id_document_type is null or id_document_type in ('image/jpeg', 'image/png', 'application/pdf'));
alter table public.profiles add column if not exists id_submitted_at   timestamptz;
alter table public.profiles add column if not exists verification_note text check (verification_note is null or char_length(verification_note) <= 300);
alter table public.profiles add column if not exists reviewed_by       uuid references public.profiles (user_id) on delete set null;
alter table public.profiles add column if not exists reviewed_at       timestamptz;

comment on column public.profiles.id_document_path  is 'Farmer''s valid ID in the private farmer-ids bucket. Written only by submit_verification().';
comment on column public.profiles.verification_note is 'Reason given by the admin when the application was rejected.';

-- Website users cannot write these fields directly (only the functions below can),
-- and nobody can approve a pending/rejected farmer who has no ID on file.
create or replace function public.protect_verification_fields()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.id_document_path is distinct from old.id_document_path
       or new.id_document_type is distinct from old.id_document_type
       or new.id_submitted_at is distinct from old.id_submitted_at
       or new.verification_note is distinct from old.verification_note
       or new.reviewed_by is distinct from old.reviewed_by
       or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'Verification details can only be changed on the verification pages.';
    end if;
  end if;
  if new.user_role = 'farmer' and new.account_status = 'active'
     and old.account_status in ('pending', 'rejected') and new.id_document_path is null then
    raise exception 'This farmer has not uploaded a valid ID yet. Approve after the ID is submitted.';
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_verification_fields() from public, anon, authenticated;

drop trigger if exists profiles_protect_verification on public.profiles;
create trigger profiles_protect_verification
  before update on public.profiles
  for each row execute function public.protect_verification_fields();

-- ---------------------------------------------------------------------
-- 2. PRIVATE STORAGE FOR IDs
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('farmer-ids', 'farmer-ids', false, 5242880, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- A farmer who is still waiting (pending / rejected) may add files to their own folder
create or replace function public.can_upload_farmer_id()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from profiles
                 where user_id = auth.uid() and user_role = 'farmer' and account_status in ('pending', 'rejected'));
$$;

grant execute on function public.can_upload_farmer_id() to authenticated;

drop policy if exists "farmer ids: owner or admin can view" on storage.objects;
create policy "farmer ids: owner or admin can view"
  on storage.objects for select to authenticated
  using (bucket_id = 'farmer-ids' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

drop policy if exists "farmer ids: waiting farmer uploads to own folder" on storage.objects;
create policy "farmer ids: waiting farmer uploads to own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'farmer-ids' and (storage.foldername(name))[1] = auth.uid()::text and public.can_upload_farmer_id());

-- Only files that are NOT the submitted ID can be removed by the farmer (a replaced draft);
-- the submitted ID stays on file while the account exists.
drop policy if exists "farmer ids: farmer removes unsent drafts" on storage.objects;
create policy "farmer ids: farmer removes unsent drafts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'farmer-ids' and (storage.foldername(name))[1] = auth.uid()::text and public.can_upload_farmer_id()
         and not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.id_document_path = storage.objects.name));

-- ---------------------------------------------------------------------
-- 3. NOTIFICATION KINDS + AUDIT ACTIONS
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('payment_paid', 'order_confirmed',
                  'new_order', 'gcash_reference', 'farmer_payment_paid', 'order_cancelled',
                  'order_placed', 'payment_submitted', 'payment_rejected', 'payment_undone',
                  'order_completed', 'buyer_order_cancelled', 'payment_updated',          -- 12
                  'account_approved', 'account_rejected'));                                 -- 13

alter table public.admin_notifications drop constraint if exists admin_notifications_kind_check;
alter table public.admin_notifications add constraint admin_notifications_kind_check
  check (kind in ('new_consumer', 'new_farmer', 'new_order', 'order_paid', 'order_cancelled',  -- 10
                  'payment_rejected',                                                           -- 12
                  'verification_submitted', 'farmer_reviewed'));                                -- 13

alter table public.admin_audit_log drop constraint if exists admin_audit_log_action_check;
alter table public.admin_audit_log add constraint admin_audit_log_action_check
  check (action in ('deactivated', 'reactivated', 'deleted', 'anonymized',   -- 10
                    'farmer_approved', 'farmer_rejected', 'viewed_id'));     -- 13

-- ---------------------------------------------------------------------
-- 4. FARMER: submit (or resubmit) the application
-- ---------------------------------------------------------------------
create or replace function public.submit_verification(p_path text, p_type text)
returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
  v_me   profiles%rowtype;
  v_when timestamptz := now();
begin
  select * into v_me from profiles where user_id = auth.uid();
  if not found or v_me.user_role <> 'farmer' then
    raise exception 'Only farmer accounts submit a valid ID.';
  end if;
  if v_me.account_status not in ('pending', 'rejected') then
    raise exception 'Your account is not waiting for verification.';
  end if;
  if p_type not in ('image/jpeg', 'image/png', 'application/pdf') then
    raise exception 'Upload a JPG, PNG or PDF file of your valid ID.';
  end if;
  if p_path is null or p_path not like auth.uid()::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'farmer-ids' and name = p_path) then
    raise exception 'Please upload your valid ID first.';
  end if;

  update profiles
  set id_document_path = p_path, id_document_type = p_type, id_submitted_at = v_when,
      verification_note = null, account_status = 'pending'
  where user_id = auth.uid();

  perform notify_admins('verification_submitted',
    v_me.full_name || coalesce(' (' || nullif(btrim(v_me.farm_name), '') || ')', '')
    || case when v_me.account_status = 'rejected' then ' sent a new valid ID after a rejection.' else ' submitted a valid ID for verification.' end,
    null, v_me.user_id, 'verify:' || v_me.user_id || ':' || (extract(epoch from v_when) * 1000000)::bigint);
  return v_when;
end;
$$;

revoke execute on function public.submit_verification(text, text) from public, anon;
grant execute on function public.submit_verification(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. ADMIN: approve or reject
-- ---------------------------------------------------------------------
create or replace function public.admin_review_farmer(p_farmer uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_f      profiles%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_admin  text := (select full_name from profiles where user_id = auth.uid());
  v_when   timestamptz := now();
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can review farmer applications.';
  end if;
  select * into v_f from profiles where user_id = p_farmer for update;
  if not found or v_f.user_role <> 'farmer' or v_f.account_status not in ('pending', 'rejected') then
    raise exception 'This farmer application is not waiting for review.';
  end if;

  if p_approve then
    if v_f.id_document_path is null then
      raise exception 'This farmer has not uploaded a valid ID yet. Approve after the ID is submitted.';
    end if;
    update profiles set account_status = 'active', verification_note = null, reviewed_by = auth.uid(), reviewed_at = v_when
    where user_id = p_farmer;
    insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name, reason)
    values (auth.uid(), v_admin, 'farmer_approved', p_farmer, 'farmer', v_f.full_name, null);
    perform add_notification(p_farmer, null, 'account_approved',
      'Your farmer account was approved. You can now add your products and receive orders.',
      'account_approved:' || p_farmer || ':' || (extract(epoch from v_when) * 1000000)::bigint, '/farmer');
  else
    if v_reason is null or char_length(v_reason) < 5 or char_length(v_reason) > 300 then
      raise exception 'Please give the farmer a reason (5 to 300 characters).';
    end if;
    update profiles set account_status = 'rejected', verification_note = v_reason, reviewed_by = auth.uid(), reviewed_at = v_when
    where user_id = p_farmer;
    insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name, reason)
    values (auth.uid(), v_admin, 'farmer_rejected', p_farmer, 'farmer', v_f.full_name, v_reason);
    perform add_notification(p_farmer, null, 'account_rejected',
      'Your farmer application was not approved: ' || v_reason || '. You can upload a new valid ID and send it again.',
      'account_rejected:' || p_farmer || ':' || (extract(epoch from v_when) * 1000000)::bigint, '/farmer/verify');
  end if;

  perform notify_admins('farmer_reviewed',
    coalesce(v_admin, 'An admin') || case when p_approve then ' approved ' else ' rejected ' end || v_f.full_name || '''s farmer application.',
    null, p_farmer, 'reviewed:' || p_farmer || ':' || (extract(epoch from v_when) * 1000000)::bigint);
end;
$$;

revoke execute on function public.admin_review_farmer(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_farmer(uuid, boolean, text) to authenticated;

-- Opening an ID is recorded (who looked at whose ID, when)
create or replace function public.log_id_view(p_farmer uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an eFarm admin can view farmer IDs.';
  end if;
  insert into admin_audit_log (admin_id, admin_name, action, target_id, target_role, target_name)
  select auth.uid(), (select full_name from profiles where user_id = auth.uid()), 'viewed_id', p.user_id, 'farmer', p.full_name
  from profiles p where p.user_id = p_farmer and p.user_role = 'farmer';
end;
$$;

revoke execute on function public.log_id_view(uuid) from public, anon;
grant execute on function public.log_id_view(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. CHECK: every line should say OK
-- ---------------------------------------------------------------------
select 'verification columns' as item,
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'profiles'
                  and column_name in ('id_document_path', 'id_document_type', 'id_submitted_at', 'verification_note', 'reviewed_by', 'reviewed_at')) = 6
            then 'OK' else 'MISSING' end as result
union all
select 'private farmer-ids bucket', case when exists (select 1 from storage.buckets where id = 'farmer-ids' and not public) then 'OK' else 'MISSING' end
union all
select 'ID storage rules', case when (select count(*) from pg_policies where policyname like 'farmer ids:%') = 3 then 'OK' else 'MISSING' end
union all
select 'verification functions',
       case when (select count(*) from pg_proc where proname in ('submit_verification', 'admin_review_farmer', 'log_id_view')) = 3 then 'OK' else 'MISSING' end
union all
select 'verification guard trigger', case when exists (select 1 from pg_trigger where tgname = 'profiles_protect_verification') then 'OK' else 'MISSING' end;
