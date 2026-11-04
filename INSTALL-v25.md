# eFarm v25 — Cart toast, Shopping Bag, GCash QR, payment details, e-receipt

This zip is CUMULATIVE (v20–v25). Install in this order. Skip any step you already did.

## 1. Database (Supabase → SQL Editor → New snippet)
Run each file once, in order: `08` → `09` → `10` → **`11_gcash_receipts.sql`** (new).
The end of file 11 prints check rows; every row should say **OK**.
It adds: GCash number/name/QR on farmer profiles, two PRIVATE storage buckets
(`gcash-qr`, `payment-receipts`) with their access rules, payment submission,
receipt numbers and the "send the e-receipt once" bookkeeping. No security rule is turned off.

## 2. Copy the files
Unzip over `C:\Users\Grace\Documents\capstone\efarm` and say **Yes / Replace** to all.
New folder: `api\` (the e-receipt server function). `vercel.json` changed (it no longer
sends `/api/...` to the website page).

## 3. Install the email library (PowerShell, in the efarm folder)
```
npm install nodemailer
```
Check `package.json` still has `"type": "module"` (Vite projects have it already).

## 4. Gmail App Password (only you do this — never paste it in chat or in code)
1. Sign in to efarmphilippines@gmail.com → Google Account → Security → turn on **2-Step Verification**.
2. Security → **App passwords** → name it `eFarm Vercel` → Create → copy the 16 letters.
3. Vercel → efarm-v1 → Settings → Environment Variables → add:
   - `GMAIL_USER` = `efarmphilippines@gmail.com`
   - `GMAIL_APP_PASSWORD` = the 16 letters (mark it **Sensitive**)
   Both for Production and Preview. (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are already there.)

## 5. Push
```
npm run build
git add .
git commit -m "v25: cart toast, shopping bag, GCash QR, payment details, e-receipt"
git push
```
Wait for Vercel to say Ready.

## 6. Live check with TEST accounts only
1. Farmer (TEST) → My Profile → GCash payment details → upload a QR, save.
2. Buyer (TEST) → add to cart (see "Item added to cart!" and the Shopping Bag) → checkout with GCash.
3. Order page → see QR + number + Copy → type a test reference, attach a photo → Submit.
   Status shows **For verification** (NOT paid).
4. Farmer → Orders → the order shows the reference and photo → **Mark as paid**.
   The notice should say "The e-receipt was emailed to the buyer."
5. Buyer's inbox gets the e-receipt (check Spam the first time). My Orders → order → **View e-receipt**.

Notes
- The e-receipt email only works on the live Vercel site (`npm run dev` has no `/api`).
  Locally, "Mark as paid" still works and says the e-receipt was not emailed yet.
- If the email fails, the payment stays Paid; the farmer sees "Send e-receipt again".
- Each order gets at most one e-receipt email, even if "Mark as paid" is done twice.
