-- =====================================================================
-- eFarm update 05: farmer profile photo and years of farming
-- For the "Meet Our Trusted Farmers" (Home) and "Featured Farmers" (Farmers page)
-- sections, which now show REAL approved farmers instead of sample cards.
-- Run ONCE in Supabase SQL Editor (after 01 and 04).
-- =====================================================================

-- 1. Two new profile columns (additions to the ERD USERS table)
alter table public.profiles
  add column avatar_url text,
  add column years_farming integer check (years_farming is null or years_farming between 0 and 80);

comment on column public.profiles.avatar_url is 'Public web address of the profile photo (avatars bucket). Optional.';
comment on column public.profiles.years_farming is 'Years of farming experience, entered by the farmer. Optional.';


-- 2. The public farmer list now also gives the photo and years of farming
--    (still NO email or phone number)
drop function public.farmer_directory();

create function public.farmer_directory()
returns table (
  user_id uuid, full_name text, farm_name text, farm_location text, bio text,
  avatar_url text, years_farming integer
)
language sql stable security definer set search_path = public
as $$
  select p.user_id, p.full_name, p.farm_name, p.farm_location, p.bio, p.avatar_url, p.years_farming
  from public.profiles p
  where p.user_role = 'farmer' and p.account_status = 'active'
  order by (p.avatar_url is null), p.full_name;
$$;

grant execute on function public.farmer_directory() to anon, authenticated;


-- 3. Storage for profile photos: anyone can view; each user can only add or
--    change files in their own folder ("<their user id>/photo.jpg"). 2 MB limit.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "avatars: users upload own photo"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create policy "avatars: users change own photo"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create policy "avatars: users delete own photo"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Done. You should see "Success. No rows returned".
