# eFarm v33 — Product ratings & reviews

Cumulative zip (v20–v33). Install after v32 (SQL 16 must already be run).

## 1. Supabase (SQL Editor)
SQL Editor › New query › paste all of `supabase/17_product_reviews.sql` › Run.
The check at the end must show **OK** on all 3 lines. (Safe to run twice.)

Supabase may show a warning that the views `public_reviews`, `product_rating_summary` and
`farmer_rating_summary` are "security definer views". That is intended: visitors can read
visible reviews through these views without being able to read the private reviews table
(buyer IDs, order numbers and hidden reviews stay private). Do not change it.

## 2. Code
Copy the files over your efarm folder (Replace all), then `npm run build`, `git add .`, `git commit -m "v33 ratings and reviews"`, `git push`.

## 3. Live check (TEST accounts only)
- Buyer › My Orders › a Completed order shows "Rate your products ›" › pick stars (quality and packaging optional), comment › Post review.
- Product page shows the average, the 5★…1★ breakdown and the reviews ("Ana R.", "Verified purchase"). Product cards and the farmer profile show the average.
- Farmer bell: "New product review" › See review.
- Admin › Reviews: a 1–2 star review also appears in Notifications › Needs action. Open › Hide review (reason required) › the buyer is told why; Show again restores it.

## Rules (all enforced in the database)
- Only the buyer of a COMPLETED order can rate its products; one review per product line.
- Stars 1–5 required; quality/packaging optional; comment up to 1000 characters.
- The buyer can edit for 30 days; a hidden review cannot be edited.
- Admins can hide/show with a reason (audit log) but can never change stars or words.
- Hidden reviews are left out of every average.
