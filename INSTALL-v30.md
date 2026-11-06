# eFarm v30 — Phase 5: Feedback & Reports + admin Notifications page (ALL 5 PHASES)

This zip is cumulative (v20–v30) and contains every phase. If you have not installed v26–v29 yet,
install ONLY this zip, but run the SQL files in order first.

1. Supabase → SQL Editor, run once each, in this order (skip any you already ran):
   08 → 09 → 10 → 11 → 12 → 13 → 14 → 15
   The last rows of each file should all say OK.
   SQL 14 changes how orders are placed (policy check), so copy + push the files right after running it.
2. Copy the files over your efarm folder (Replace all). If you haven't yet: npm install nodemailer
3. npm run build, git add ., git commit -m "v30: professor's recommendations", git push. Wait for Vercel "Ready".
4. Live check with TEST accounts only (never real IDs or real money):
   - Phase 1: GCash payment → farmer "Payment not found" (reason) → buyer resends → farmer "Confirm payment".
   - Phase 2: new TEST farmer uploads a SAMPLE ID → admin Farmer Verification → reject/approve.
   - Phase 3: checkout needs the Cancellation Policy box; pick-up order → "Ready for pick-up".
   - Phase 4: farmer → Sales & Earnings.
   - Phase 5: buyer → order page → "Report a problem" → admin → Feedback & Reports → reply → buyer sees it.
     Admin → Notifications: "Needs action" vs "For your information".

Private storage buckets created by the SQL (never make them public):
gcash-qr, payment-receipts (11), farmer-ids (13), report-files (15).
