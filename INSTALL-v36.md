# eFarm v36 — Privacy Policy page + order emails

Cumulative zip (v20–v36). Install after v35 (SQL 19 must already be run).

What's new
- **/privacy**: the Privacy Policy page. It is linked from the footer, the Register page, My Account and the farmer's My Profile.
- **Four automatic emails**, sent from efarmphilippines@gmail.com:

  | Email | Goes to | Sent when |
  |---|---|---|
  | New order | Farmer | A new order is created for that farm |
  | Order confirmed | Buyer | The farmer confirms the order (Pending → Confirmed) |
  | Order completed | Buyer | The order becomes Completed (the buyer confirms receipt, or it completes automatically after 7 days) |
  | Refund processed | Buyer | A refund is **recorded**. That means one of two things: a refund request is set to **Resolved** with an amount and a reference, or an order is cancelled with a refund recorded |

  These do **not** send an email: a refund request that is only submitted, under review or approved; a status saved again with no change; a failed checkout.
- **Admin › Order Emails**: shows every email, sent or failed. A Retry button resends one, and **Send queued emails now** sends everything waiting.
- No existing feature is removed. The in-app notifications and the e-receipt email work exactly as before.

---

## Step 1. Turn on pg_net (one switch)
Supabase › Database › **Extensions** › search `pg_net` › **Enable**.
This lets the database wake up the email sender right after an email is queued. pg_cron is already on from v35.

## Step 2. Run SQL 20
Supabase › SQL Editor › New query › paste all of `supabase/20_email_notifications.sql` › **Run**.
The check at the end should show:
- email outbox + RLS ............ OK
- triggers ...................... OK
- pg_net (wakes the sender) ..... OK  (if it says ENABLE PG_NET, do Step 1 and run the file again)
- retry job (every 10 minutes) .. OK
- email secret saved ............ NOT SET (normal for now; Step 3 fixes it)

## Step 3. Create the email secret (you do this yourself; never paste it in chat)
The secret is the "password" that the Vercel email function uses to collect queued emails from the database.

1. In **PowerShell**, make a long random value:
   ```powershell
   -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 48 | ForEach-Object {[char]$_})
   ```
   Copy the result. Keep the PowerShell window open until step 3 below is done.
2. **Vercel** › efarm-v1 › Settings › Environment Variables › **Add**:
   - Key `EMAIL_JOB_SECRET`, Value = the copied text, Environments: Production (+ Preview if you use it). Mark it **Sensitive**.
   - (Optional) Key `SITE_URL`, Value `https://efarm-v1.vercel.app`. This is the address used in the email buttons; leave it out to use that default.
3. **Supabase SQL Editor** › New query. Paste the line below, put your value between the quotes, then Run:
   ```sql
   select private.set_email_settings('PASTE-THE-SAME-VALUE-HERE', 'https://efarm-v1.vercel.app');
   ```
   It answers `Saved. Emails will be sent through https://efarm-v1.vercel.app/api/send-emails`.
   The database keeps only a scrambled copy (hash) of the value. **Delete that query tab afterwards** so the text is not kept in your saved queries.
4. Run the check from Step 2 again (or just the last line); **email secret saved** should now say **OK**.

`GMAIL_USER` and `GMAIL_APP_PASSWORD` are already set from the e-receipt (v28). No service-role key is used.

## Step 4. Code
Copy the files over your efarm folder (Replace all), then in PowerShell:
```powershell
cd C:\Users\Grace\Documents\capstone\efarm
npm run build
git add .
git commit -m "v36 privacy policy + order emails"
git push
```
Vercel redeploys automatically, and the new `EMAIL_JOB_SECRET` takes effect with this deploy.
(If you added the variable **after** a deploy, redeploy once: Vercel › Deployments › ⋯ › Redeploy.)

---

## Step 5. Test with TEST accounts only (use test email inboxes you control)
1. Log out › scroll to the footer › **Privacy Policy** opens. Log in › open it again. Check My Account › the link at the bottom.
2. TEST buyer: place an order with products from **two** TEST farmers › each TEST farmer receives a "New order" email with only their own products.
3. TEST farmer: **Confirm order** › the TEST buyer receives "Your order EF-… was confirmed".
4. Deliver or pick up › buyer taps **Order Received** › the buyer receives "Order EF-… is complete. Thank you!" with **Rate your products**.
5. Refund: buyer submits a refund request › admin sets it to Under Review, then **Approved**. **No email** is sent at either step.
   Admin sets it to **Resolved**, with the amount and the GCash reference › the buyer receives "Refund recorded for order EF-…".
6. Admin › **Order Emails** › all of them show **Sent**.
7. Click each email's button. It should open the matching eFarm page; if you are logged out, eFarm asks you to log in first.

If an email shows **Failed**, the error is listed next to it. Fix the cause and press **Retry**. Common causes:
- **"EMAIL_JOB_SECRET does not match"**: the Vercel value and the SQL value are different. Repeat Step 3 with ONE value.
- **"Order emails are not set up yet"**: a Vercel variable is missing. Add it, then redeploy.
- **Gmail limits**: a normal Gmail account can send a limited number of emails per day, which is plenty for the capstone.

---

## TO CONFIRM before the Privacy Policy is final
The page only says what the website actually does. These points need an answer from you or your adviser, not from me:
1. **Who handles privacy requests** (a Data Protection Officer or a named contact person). Right now the page sends people to the official contact email.
2. **How long order and payment records are kept** (for example "5 years"). Right now it says "for legitimate recordkeeping", with no number of years.
3. **Supabase region**: Supabase › Project Settings › General › Region. If it is outside the Philippines, the page already says that data "may" be stored abroad; you can name the region.
4. **Legal review**: have your adviser or a lawyer read the final wording against RA 10173 and the NPC rules (for example, whether registration with the NPC applies).
5. **Update the date**: change `PRIVACY_UPDATED` at the top of `src/pages/PrivacyPolicy.jsx` whenever you change the wording.

## Found while checking (not changed in v36)
- **Deleted farmer accounts that have order history** are anonymized, but the valid-ID photo and GCash number/QR are **not** cleared yet: that code (SQL 10) was written before those fields existed (SQL 11 and 13). The policy is worded so it does not promise otherwise. A small fix can clear them and delete the files; ask for it as the next step.
- The Contact page card "Trusted & Secure — Your information is always safe." is a stronger promise than the Privacy Policy makes. I suggest changing it to "Your information is protected", or similar.
