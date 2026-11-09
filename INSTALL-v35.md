# eFarm v35 — Phase D: new cancellation rules (built, switched OFF)

Cumulative zip (v20–v35). Install after v34 (SQL 16–18 must already be run).

## 1. Supabase (SQL Editor)
SQL Editor › New query › paste all of `supabase/19_cancellation_rules.sql` › Run.
The check at the end should show:
- cancellation requests + RLS ........ OK
- functions .......................... OK
- draft policy saved for review ...... OK
- hourly job ......................... OK   (says ENABLE PG_CRON if pg_cron is off → enable it, run the file again)
- new rules .......................... OFF (waiting for approval)

Nothing changes for buyers yet. The new rules stay OFF.

## 2. Code
Copy the files over your efarm folder (Replace all), then `npm run build`, `git add .`, `git commit -m "v35 cancellation rules (off)"`, `git push`.
Run SQL 19 BEFORE pushing (the order pages read the new columns).

## 3. When the policy is approved (not before)
Admin › Account Settings › Cancellation Policy › **New cancellation rules**:
1. Read the draft. Use **Edit draft** › **Save draft** for any wording change.
2. **Publish and turn on** › confirm. The draft becomes the new policy version and the rules start.
3. If needed: **Turn the rules off** stops requests and automatic cancellation at once (the text stays).

## What the rules do (only while ON)
- Buyer: **Request cancellation** on a Confirmed / Ready / Out-for-delivery order (Pending orders are still cancelled directly).
- Farmer (or admin): **Approve** or **Decline** (a reason is required to decline).
- A PAID order is cancelled only with a refund record: amount + GCash reference (or how the cash was returned).
- GCash orders placed under the new policy: payment details due within 72 hours, reminder 24 hours before, automatic
  cancellation after the deadline (never while the farmer is checking submitted details; 24 more hours after "Not verified").
  Older orders and cash orders are never cancelled automatically.
- Admin alerts: a cancellation request or a payment check waiting 48 hours; a payment still unchecked 2 days after its deadline.

## Test with TEST accounts only (after turning the rules on)
- Buyer: Confirmed order › Request cancellation › reason › Send.  Farmer: order page › Decline (reason) or Approve.
- Paid order: Approve / Cancel order asks for the refund amount + reference.  Buyer sees "Refund recorded" under Payment information.
- New GCash order: My Orders shows "Pay by …". (Automatic cancellation runs hourly; to test it quickly, use a TEST order.)
