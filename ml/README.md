# eFarm Predictive Pricing Advisor — data, model and evaluation

This folder holds everything behind the Pricing Advisor (v37):
- the real dataset;
- the scripts that clean it, train the models and test them;
- the trained models;
- the test results.

Every number below was produced by these scripts. Nothing here was typed in by hand.

## 1. Dataset

| | |
|---|---|
| **Source** | Philippine Statistics Authority (PSA), OpenSTAT. Exported by the team on 3 Dec 2026. |
| **Tables** | `2M4AFN01` Cereals: Farmgate Prices by Geolocation, Commodity, Year and Period (Farm Price Survey; last updated by PSA 13 Nov 2026)<br>`2M4AFN03` Beans and Legumes: Farmgate Prices by Geolocation, Commodity, Year and Period (Crops Production Survey) |
| **Licence** | CC BY: free to use and adapt if PSA is credited. See https://openstat.psa.gov.ph/Terms. The website shows this credit. |
| **Price type** | Farmgate (price paid to farmers at the farm), ₱ per kg, monthly |
| **Coverage** | Palay and corn: Jan 2016 – Oct 2026. Mungbean and peanut: Jan 2024 – Sep 2026. The whole country, every region and every province (109 locations). |
| **Preliminary values** | 1,355 recent values are marked preliminary by PSA (palay Oct 2026; corn and beans Q3 2026) and flagged `is_preliminary`. |

### Cleaning (`build_dataset.py`)

| Processing stage | Number of records |
|---|---:|
| Cells in both PSA files (all crops, all periods, including the "Annual" column) | 177,489 |
| Monthly values for the 4 eFarm crops | 90,576 |
| Blank in the source (`..`, no data) | −44,082 |
| Zero price (no reported sale, treated as missing; never filled in) | −18,707 |
| Duplicate records removed (same place, variety and month) | 0 |
| Unrealistic prices removed (below ¼ or above 4× the median of that place and variety) | −16 |
| **Final usable dataset** | **27,771** |

What the cleaning did:
- **Crops kept:** palay (Other variety and Fancy, dry at 14% moisture), corngrain (yellow and white, matured), mungbean (4 kinds) and peanut (4 kinds). Green corn was left out because it is a different product.
- **Names and dates:** location names were standardised and each month became a date (`YYYY-MM-01`).
- **The 16 removed values:** for example ₱7/kg monggo in Negros Oriental, against a usual price of about ₱60. They are listed in `out/dataset_summary.json`.
- **Missing values:** nothing was imputed. A missing month stays missing, and the chart shows a gap there.

| Crop | Records | Province-level | Regional + national |
|---|---:|---:|---:|
| Palay | 11,052 | | |
| Mais | 12,492 | | |
| Monggo | 2,095 | | |
| Mani | 2,132 | | |
| **Total** | **27,771** | **20,026** | **7,745** |

Regional and national values are PSA's own averages of the provinces. Counting only the provinces, there are still 20,026 independent observations.

**Limitation:** the beans table only starts in 2024, so monggo and mani series have at most 33 months of history.

## 2. Prediction method

| | |
|---|---|
| **Task** | Estimate the farmgate price 1, 2 and 3 months after the latest PSA month, for one location and variety |
| **Target** | `log(price[t+h] / price[t])`, the relative change. Predicting the change makes cheap and expensive series comparable, so one model can learn from all 109 locations. |
| **Inputs** (only data known at month *t*) | price change over the last 1 and 3 months; price compared with its 12-month average; the change in the same months last year; the month being estimated (12 indicators); the crop (4 indicators) |
| **Models tried** | ridge regression (linear, α = 1); gradient boosting (HistGradientBoosting, 200 trees, depth limited by 15 leaves, ≥ 40 samples per leaf); a blend of ridge with last month's price |
| **Baselines** | last month's price (naive); the same month last year (seasonal naive); mean of the last 3 months; average of all earlier months |
| **Training examples** | 24,714 (1 month ahead), 23,235 (2 months), 22,374 (3 months) |

We did not use deep learning or long time-series models. Each series has at most 130 months, and many have gaps. A pooled regression over all series is simpler to explain and test, and it is harder to overfit.

### How it was tested (`model.py`): no data leakage

- **Chronological, rolling-origin test.** For every month in the test, the models are re-trained using only examples whose target month had already happened by then. They then estimate the following months.
- **Two windows.** The 12 months before the test window are the *validation* window. The method for each crop was chosen there, by its average error over 1–3 months ahead. The last 12 months are the *test* window, used only to report results.
- **Statistical check.** A paired bootstrap over the 12 test months (2,000 resamples) checks whether the chosen model really beats "last month's price".

### Test results (test window, all locations)

Error figures are in ₱ per kg, as MAE (average miss) / RMSE (penalises big misses more) / MAPE (average miss as a % of the price).

| Crop (test window) | Method chosen | Months ahead | Model | Last month's price | Same month last year | Historical average |
|---|---|---:|---|---|---:|---:|
| Palay (Nov 2025 – Oct 2026) | Blend of ridge and last price | 1 | 1.70 / 2.31 / 7.9% | 1.73 / 2.34 / 8.2% | 4.54 | 3.22 |
| | | 2 | 2.56 / 3.39 / 11.9% | 2.74 / 3.54 / 12.9% | 4.53 | 3.24 |
| | | 3 | 3.04 / 4.09 / 13.8% | 3.35 / 4.37 / 15.4% | 4.52 | 3.29 |
| Mais (Oct 2025 – Sep 2026) | Blend of ridge and last price | 1 | 2.27 / 4.08 / 10.8% | 2.28 / 4.24 / 10.9% | 4.45 | 4.52 |
| | | 2 | 2.80 / 4.45 / 13.3% | 2.84 / 4.66 / 13.6% | 4.68 | 4.68 |
| | | 3 | 3.27 / 5.02 / 15.5% | 3.34 / 5.22 / 16.1% | 4.88 | 4.80 |
| Mani (Oct 2025 – Sep 2026) | Gradient boosting | 1 | 9.71 / 16.45 / 14.9% | 9.61 / 18.33 / 14.8% | 13.69 | 12.53 |
| | | 2 | 11.85 / 18.36 / 18.3% | 12.53 / 21.11 / 19.7% | 15.09 | 13.17 |
| | | 3 | 13.25 / 19.62 / 21.0% | 14.78 / 23.15 / 24.2% | 16.02 | 13.59 |
| Monggo (Oct 2025 – Sep 2026) | Ridge regression | 1 | 6.41 / 11.10 / 9.4% | 5.81 / 11.52 / 8.5% | 10.13 | 9.69 |
| | | 2 | 8.41 / 13.00 / 12.5% | 7.95 / 13.83 / 11.7% | 11.10 | 10.25 |
| | | 3 | 10.61 / 15.67 / 16.5% | 10.55 / 16.55 / 16.4% | 12.02 | 11.14 |

**Compared with "last month's price"** (MAE averaged over 1–3 months ahead; 95% bootstrap interval of the difference):

| Crop | Improvement | 95% interval (₱/kg) | Test months where the model did better | Used on the website |
|---|---:|---|---:|---|
| Palay | **6.6% better** | −0.28 to −0.05 (significant) | 10 of 12 | Yes |
| Mani | **5.5% better** | −1.38 to −0.10 (significant) | 7 of 12 | Yes. Gains come at 2–3 months ahead; at 1 month it is equal to the baseline. |
| Mais | 1.3% better | −0.10 to +0.03 (**not** significant) | 8 of 12 | Yes, with a note that it is about as accurate as last month's price |
| Monggo | **4.7% worse** | −0.02 to +0.78 | 3 of 12 | **No.** The website shows PSA history only (status `not_used`). |

**Likely range.** The range is meant to hold the real price 8 times out of 10 (80%). It is the 10th to 90th percentile of the model's relative errors. The range limits were set on the first half of the test window and then checked on the second half. They held the real price in these shares of months:

| Crop | 1 month ahead | 2 months | 3 months |
|---|---:|---:|---:|
| Palay | 76.7% | 63.4% | 62.6% |
| Mais | 73.4% | 74.7% | 77.7% |
| Mani | 84.2% | 82.7% | 80.9% |

So the ranges are somewhat too narrow for palay 2–3 months ahead, because palay prices moved sharply in 2025–2026.

## 3. How it runs in eFarm

```
PSA OpenSTAT (Excel)  →  build_dataset.py   →  out/efarm_psa_farmgate_prices.csv  (27,771 rows)
                      →  model.py           →  out/model_evaluation.json, out/backtest_predictions.csv
                      →  train_final.py     →  out/price_forecasts.csv, out/efarm_price_models.pkl, out/model_description.json
                      →  gen_data_sql.py    →  supabase/21b_price_data_part*.sql
Supabase tables (21_price_forecasting.sql): price_sources · price_series · historical_prices · price_models · price_forecasts
Website (read-only): Products › Predictive Pricing Advisor (chart + estimate) and the product form's Pricing Advisor line
```

- **Where the models run.** The models are trained offline, and their forecasts are stored in Supabase. The website never computes or invents a price; it only reads the stored ones.
- **Who can change the data.** Anyone can read the five tables (they are public statistics). Nobody can write to them from the website; only someone running SQL in the editor can.
- **Forecasts.** A forecast is stored only for a series with at least 12 months of PSA data and a price within the last 3 months. That gives 930 forecast rows for 310 series of palay, mais and mani.
- **No double import.** Each month of each series can be stored only once, because the table's key is series + month.

### Updating with new PSA data

1. Download the same two tables again from OpenSTAT as Excel.
2. Run:
   ```
   python3 build_dataset.py 2M4AFN01.xlsx 2M4AFN03.xlsx out
   python3 model.py out
   python3 train_final.py out
   python3 gen_data_sql.py out ../supabase
   ```
3. Run the new 21b files in the Supabase SQL Editor. Prices already loaded are skipped.

New forecasts or models need new model ids, or the old rows deleted first. Ask before doing that.

Requirements: Python 3, `pip install numpy scikit-learn openpyxl`.

## 4. Limitations and items to verify

- **Not a guaranteed price.** These are estimates from past prices. Weather, imports and government policy can move prices outside the likely range.
- **Farmgate, not retail.** eFarm sellers may add drying, packing or delivery costs. The website says so.
- **Beans are short series.** Monggo has no forecast yet. Mani forecasts rest on 2–3 years of data.
- **Older bean data.** PSA's older "Other Crops" table (2010–2024) could extend the bean history. It comes from a different survey method, so it was not mixed in.
- **San Fabian.** There is no data for San Fabian itself; Pangasinan province is the closest PSA level.
- **Preliminary values.** The latest months are preliminary, and PSA may revise them.
- **Updates.** Forecasts are as of the last PSA month (Oct 2026 for palay, Sep 2026 for the others). They need re-running when PSA publishes new months.
- **Library version.** Results depend on the scikit-learn version used (1.9.1). Re-running with another version can change the last decimals.
