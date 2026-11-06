# eFarm v31 — Phases A + B (no new SQL)

Cumulative zip (v20–v31). Install after v30. Nothing to run in Supabase for this one.

1. Copy the files over your efarm folder (Replace all), then npm run build, git add ., git commit, git push.
2. Live check with TEST accounts:
   - Admin › Orders › open a GCash order with a receipt → "Proof of payment" (photo, reference, amount, sent time, history).
   - Admin › Payments → "Sent <time>" under each reference.
   - Admin › Farmer Sales → compare farmers, search, Daily/Weekly/Monthly/Yearly, "View sales" for one farmer.
   - Farmer → bell → "See all notifications" → filters; "Review payment" opens the order at the Payment section.

Sales rule (now the same everywhere): a sale = an order that is COMPLETED and PAID, dated by when it was completed.
Admin Dashboard, Reports and Farmer Sales now follow the farmers' own Sales & Earnings page.
Still to come in Phase C: the buyer's name inside the farmer's payment notification (needs the next SQL file).
