# eFarm v29 — Phase 4: Sales and Earnings (farmers)

Cumulative zip (v20–v29). Install after v28. NO new SQL in this phase.

1. Copy the files over your efarm folder (Replace all), then npm run build, git add ., git commit, git push.
2. Live check: log in as an approved TEST farmer → "Sales & Earnings" in the farmer menu.

How the numbers are counted (decision D3)
- Total sales (gross) = orders that are COMPLETED and PAID. Pending, unpaid and cancelled orders are never counted.
- Verified payments = orders marked paid (even if not completed yet). Pending payments = unpaid, not cancelled.
- These are gross sales. eFarm does not record the farmer's costs, so the page never calls it profit.
- Each farmer only sees their own orders (the database rule that already protects orders).
- Daily / weekly (Monday start) / monthly / yearly use Philippine time and the date the order was completed.
