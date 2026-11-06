# eFarm v28 — Phase 3: Cancellation Policy + "Ready for pick-up"

Cumulative zip (v20–v28). Install after v27 (SQL 12 and 13 must already be run).

1. Supabase → SQL Editor: run `supabase/14_pickup_ready_policy.sql` once. The last rows should all say OK.
   IMPORTANT: install the website files right after running SQL 14. From then on orders are placed through
   place_order_ack (the policy check). The OLD website (without v28) cannot place orders after SQL 14.
2. Copy the files over your efarm folder (Replace all), then npm run build, git add ., git commit, git push.
3. Live check with TEST accounts:
   - Checkout without ticking "I have read the Cancellation Policy" → it asks you to tick it. Tick → order placed.
   - Order page → "Cancellation Policy (you accepted version 1)". /policy/cancellation shows the full text.
   - Farmer: pick-up order → Confirm order → "Ready for pick-up" → buyer gets a notification → Mark completed.
   - Admin → Account Settings → Cancellation Policy → Edit → Save new version.

The approved policy wording is already in SQL 14 (refund arranged with the farmer; no repeated-cancellation rule).
