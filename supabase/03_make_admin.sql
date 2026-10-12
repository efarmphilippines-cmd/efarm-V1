-- eFarm: make an existing account an Admin (for your group or Authorized Personnel).
-- 1. The person first registers on the website (as a Consumer) and confirms their email.
-- 2. Replace the email below with theirs, then run this in Supabase SQL Editor.
-- Only the database owner (you, in the SQL Editor) or an existing admin can do this.
update public.profiles
set user_role = 'admin', account_status = 'active'
where email = 'PUT-THE-EMAIL-HERE@gmail.com'
returning full_name, email, user_role, account_status;
-- You should see 1 row. If you see 0 rows, the email is wrong or they have not registered yet.
