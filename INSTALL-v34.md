# eFarm v34 — Buyer Hub: Order Received → Rate Products, Refund Requests, Admin payment verification

Cumulative zip (v20–v34). Install after v33 (SQL 16 and 17 must already be run).

## 1. Supabase (SQL Editor)
SQL Editor › New query › paste all of `supabase/18_refunds_receipt_rating.sql` › Run.
The check at the end must show **OK** on all 4 lines. (Safe to run twice.)

What it changes (nothing is deleted):
- "Order Received" now also needs the payment to be recorded as Paid, and cannot be confirmed twice.
- A payment cannot be marked Paid twice (same farmer/admin permissions as before).
- New: refund requests (tables refund_requests, refund_request_items, refund_events + private bucket refund-files).
- Reviews get an optional "Overall experience" rating.
- Orders with an open refund request are not auto-completed after 7 days.

## 2. Code
Copy the files over your efarm folder (Replace all), then `npm run build`, `git add .`, `git commit -m "v34 buyer hub, refunds, payment verification"`, `git push`.
Run SQL 18 BEFORE pushing the code (the new pages read the new tables).

## 3. Live check (TEST accounts only)
- Farmer: a cash pick-up order › Mark picked up › tick "I also received the cash payment".
- Buyer › My Orders › Delivered / picked up › **Order Received** › confirm › you land on **Rate Products**. Click "Rate later" › the order is under **To rate** with a **Rate Product** button. Rate › "Thank you for your review!".
- Buyer › an order that was delivered / picked up (within 7 days) › **Request a Refund** › choose the missing product › explain › Submit › "Refund Request Submitted!". Account menu › **Refund Requests** shows the status.
- Farmer › Orders › **Refund requests** › respond.
- Admin › **Refund Requests** › Open › change status + message (Resolved = record the refunded amount and reference only after it was really sent).
- Admin › Payments › **Review payment** › receipt, facts and **Confirm payment** are visible at the top.

## Rules (all enforced in the database)
- Nothing is refunded, approved or rejected automatically; the order and payment records are never changed by a refund request.
- One open refund request per order. Refund photos are private (buyer + admins).
- "To rate" is not a stored order status: it is a completed order with a product the buyer has not rated yet.
