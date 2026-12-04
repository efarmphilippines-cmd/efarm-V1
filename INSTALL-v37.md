# eFarm v37: Predictive Pricing Advisor with real PSA data

## Already done (nothing to run again)
- `supabase/21_price_forecasting.sql`: the 5 new tables. Claude applied this to your Supabase with your approval (3 Dec 2026).
- `supabase/21b_price_data_*.sql`: you ran these. The live database has 27,771 PSA prices, 653 series, 4 models and 930 forecasts. The counts and price totals per crop were checked against the cleaned dataset and match exactly.

The SQL files are in this zip only so they are kept in your project. Do not run them again (it would be harmless, just unnecessary).

## What changed on the website
- **Products › Predictive Pricing Advisor:**
  - real PSA farmgate prices for the chosen crop;
  - a location (default Pangasinan) and a variety;
  - a 12-month, 3-year or full history chart;
  - the estimate for the next 1–3 months with its likely range;
  - the model's tested accuracy and the PSA credit.

  Mung beans show PSA history but no estimate, because the model did not pass testing.
- **Product form (farmers, and admins posting for a farmer):**
  - the Pricing Advisor line now uses the PSA estimate for the farmer's own province if PSA has it (otherwise Pangasinan);
  - "Use ₱…" fills in the price;
  - `suggested_price` stores what was suggested.
- **Admin › Market Prices:** still works, but it now says that hand-typed prices are kept for records only. The old demand × supply formula is no longer shown to buyers or farmers.
- **New folder `ml/`:**
  - the dataset (`out/efarm_psa_farmgate_prices.csv`) and the original PSA Excel files;
  - the scripts and the trained models;
  - the test results and `README.md` (the full dataset and evaluation report).

Nothing else was changed. The old `market_prices` table and its 4 demo rows are kept.

## Install (PowerShell)
1. Unzip and copy everything into `C:\Users\Grace\Documents\capstone\efarm` (Replace all).
2. Run:
   ```powershell
   cd C:\Users\Grace\Documents\capstone\efarm
   npm run build
   git add .
   git commit -m "v37 predictive pricing advisor with PSA data"
   git push
   ```
3. Wait for Vercel to finish deploying (about 1–2 minutes).

## Check on the live site
1. Open **Products** and scroll to **Predictive Pricing Advisor**. You should see Rice, Pangasinan, latest PSA price ₱24.72/kg (Oct 2026) and Estimate for Nov 2026 ₱24.78/kg (likely ₱22.65 – ₱29.42).
2. In **Our Products**, choose Corn, then Peanuts, then Mung Beans:
   - Corn: ₱13.45 → estimate ₱13.59 (Oct 2026).
   - Peanuts: ₱65.00 → ₱62.90.
   - Mung Beans: ₱90.00 and "No estimate yet".
3. Change the location to **Philippines** and the period to **Last 12 months**. The chart and numbers should change.
4. Log in as a TEST farmer › My Products › Add product › Crop **Palay**, Per **kg**. The Pricing Advisor line should show the estimate. Click **Use ₱…** and the price box fills in.
5. Take your screenshots for Chapter 4 there.

If the advisor says "PSA prices could not be loaded", send Claude a screenshot.
