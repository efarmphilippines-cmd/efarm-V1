# eFarm v32 — Phase C: order tracking + "Confirm Order Received"

Cumulative zip (v20–v32). Install after v31.

## 1. Supabase (SQL Editor)
1. Database › Extensions › search **pg_cron** › Enable (needed for the automatic 7-day completion).
2. SQL Editor › New query › paste all of `supabase/16_order_tracking.sql` › Run.
3. The check at the end must show **OK** on every line. If the last line says ENABLE PG_CRON, do step 1, then run the file again (it is safe to run twice).

## 2. Code
Copy the files over your efarm folder (Replace all), then `npm run build`, `git add .`, `git commit -m "v32 order tracking"`, `git push`.

## 3. Live check (TEST accounts only)
- Farmer › a pick-up order: Confirm order › Ready for pick-up › Mark picked up.
- Farmer › a delivery order: Confirm order › Out for delivery › Mark delivered.
- Farmer no longer has "Mark completed"; the order waits for the buyer.
- Buyer › bell "Please confirm receipt" › order page › **Confirm Order Received** → Completed. The farmer gets "Buyer received the order".
- Admin › Orders › ••• on a "Delivered / picked up" order → **Close as completed** (for when the buyer never answers).

## What changed
- New statuses: **Out for delivery** (delivery only) and **Delivered / picked up**. Orders are completed by the buyer's confirmation, by an admin, or automatically 7 days after handover when there is no open report on the order.
- The handover saves who recorded it and when. A delivered / picked-up order can no longer be cancelled.
- Farmer payment notifications now include the buyer's name.
- Old completed orders keep their history (the timeline does not invent steps for them).
