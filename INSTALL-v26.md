# eFarm v26 — Phase 1: payment validation + order notifications

Cumulative zip (v20–v26). Install after v25.

1. Supabase → SQL Editor: run `supabase/12_payment_review_notifications.sql` once (after 08–11).
   The last rows should all say OK.
2. Copy the files over your efarm folder (Replace all), then:
   npm run build
   git add .
   git commit -m "v26: payment validation and notifications"
   git push
3. Live check with TEST accounts:
   - Buyer sends a GCash reference → farmer opens the order → "Payment not found" → reason.
   - Buyer sees "Not verified" + reason, sends new details → farmer "Confirm payment".
   - Order page shows "Verified by you" and Payment history; buyer gets notifications.

What changed for users
- Farmers: "Confirm payment" (GCash) / "Mark as paid" (cash), new "Payment not found" with a reason,
  expected amount + checklist, payment history, who verified. Cancel can include a reason.
- Buyers: notified when an order is placed, payment details sent, payment not verified, cancelled (with reason),
  completed, or payment changed back to Unpaid. "Not verified" status with the reason and a resend form.
- Admins: "Not verified" tab in Payments, who verified each payment, notification for rejected payments.
