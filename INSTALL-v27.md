# eFarm v27 — Phase 2: farmer verification with a valid ID

Cumulative zip (v20–v27). Install after v26 (SQL 12 must already be run).

1. Supabase → SQL Editor: run `supabase/13_farmer_verification.sql` once. The last rows should all say OK.
   It creates the PRIVATE storage bucket "farmer-ids" — do not make it public.
2. Copy the files over your efarm folder (Replace all), then npm run build, git add ., git commit, git push.
3. Live check with TEST accounts:
   - Register a new TEST farmer → confirm the email → log in → "Verify your account" → upload a sample ID → Submit.
   - Admin → Farmer Verification → Review → Show ID → Reject with a reason.
   - Farmer logs in again → sees the reason → uploads a new file → Send again.
   - Admin approves → farmer gets "Account approved" and can add products.

Notes
- Farmers who were already approved stay approved (no ID needed).
- Pending farmers who registered before this update must upload an ID before an admin can approve them.
- A rejected farmer can now log in (to see the reason and resend); suspended/deleted accounts are still blocked.
- Use a sample/test image for testing, never a real person's ID.
