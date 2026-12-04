"""Write the data files that load the cleaned PSA dataset, the models and the forecasts into Supabase.
usage: python3 gen_data_sql.py out ../sql"""
import csv, json, sys
from datetime import date
OUT, SQL = sys.argv[1], sys.argv[2]
CAT = {'Palay': 1, 'Monggo': 2, 'Mani': 3, 'Mais': 4}
q = lambda v: 'null' if v in (None, '') else "'" + str(v).replace("'", "''") + "'"
summary = json.load(open(f'{OUT}/dataset_summary.json'))
ev = json.load(open(f'{OUT}/model_evaluation.json'))
rows = list(csv.DictReader(open(f'{OUT}/efarm_psa_farmgate_prices.csv')))
fc = list(csv.DictReader(open(f'{OUT}/price_forecasts.csv')))

series = {}
for r in rows:
    k = (r['source_code'], r['location'], r['psa_commodity'])
    if k not in series:
        series[k] = {'id': len(series) + 1, **r}
TODAY = date.today().isoformat()

head = ["-- eFarm 21b part 1: sources, series, models, forecasts (run AFTER 21_price_forecasting.sql)", "begin;"]
src = summary['sources']
head.append("insert into public.price_sources (source_code, title, publisher, survey, url, license, latest_update, retrieved_on, notes) values")
head.append(",\n".join([
    f"({q('2M4AFN01')}, {q(src['2M4AFN01']['title'])}, 'Philippine Statistics Authority (PSA), OpenSTAT', {q(src['2M4AFN01']['survey'])}, {q(src['2M4AFN01']['url'])}, 'CC BY (credit PSA; https://openstat.psa.gov.ph/Terms)', '2026-11-13', '2026-12-03', {q(src['2M4AFN01']['preliminary_note'])})",
    f"({q('2M4AFN03')}, {q(src['2M4AFN03']['title'])}, 'Philippine Statistics Authority (PSA), OpenSTAT', {q(src['2M4AFN03']['survey'])}, {q(src['2M4AFN03']['url'])}, 'CC BY (credit PSA; https://openstat.psa.gov.ph/Terms)', null, '2026-12-03', {q(src['2M4AFN03']['preliminary_note'])})",
]) + "\non conflict (source_code) do nothing;")
head.append("insert into public.price_series (series_id, category_id, psa_commodity, variety, location, location_level, region, unit, price_type, source_code) values")
head.append(",\n".join(f"({s['id']}, {CAT[s['commodity']]}, {q(s['psa_commodity'])}, {q(s['variety'])}, {q(s['location'])}, {q(s['location_level'])}, {q(s['region'])}, 'kg', 'Farmgate', {q(s['source_code'])})" for s in series.values()) + "\non conflict do nothing;")

# models: one per crop, the method chosen on the validation window
NICE = {'blend_naive_ridge': 'Blend: average of ridge regression and last month\'s price', 'ridge_regression': 'Ridge regression (pooled across all PSA series)',
        'gradient_boosting': 'Gradient boosting regression (pooled across all PSA series)'}
models = {}
for i, c in enumerate(['Palay', 'Mais', 'Monggo', 'Mani'], start=1):
    ch = ev['chosen'][c]; vs = ev['vs_naive'][c]
    sig = vs['ci95'][1] < 0
    status = 'not_used' if vs['improvement_pct'] <= 0 else 'active'
    res = {f'h{h}': {'model': ev['by_commodity_horizon'][f'{c} h={h}'][ch], 'last_month_price': ev['by_commodity_horizon'][f'{c} h={h}']['naive_last_price'],
                     'seasonal_naive': ev['by_commodity_horizon'][f'{c} h={h}']['seasonal_naive'], 'historical_average': ev['by_commodity_horizon'][f'{c} h={h}']['historical_average']} for h in (1, 2, 3)}
    res['average_mae'] = ev['average_mae'][c]; res['vs_last_month_price'] = vs
    rf = {f'h{h}': ev['range'][f'{c} h={h}'] for h in (1, 2, 3)}
    vw, tw = ev['validation_window'][c], ev['test_window'][c]
    last = max(r['period_month'] for r in rows if r['commodity'] == c)
    desc = (f"{NICE[ch]}. Predicts log(price in h months / latest price) from the last 1–3 month price changes, the price vs. its 12-month average, "
            f"the change in the same months last year, the target month and the crop. Chosen on the validation window; tested on {tw[0][:7]} to {tw[1][:7]} "
            f"(rolling origin, re-trained every month with only data available at that time).")
    if status == 'not_used':
        desc += " NOT USED: in testing it was less accurate than simply using last month's price (too little history: PSA's bean series starts in 2024)."
    models[c] = i
    head.append(f"insert into public.price_models (model_id, category_id, method, status, trained_on, data_until, training_examples, validation_window, test_window, test_results, improvement_pct, significant, range_factors, description) values "
                f"({i}, {CAT[c]}, {q(ch)}, {q(status)}, {q(TODAY)}, {q(last)}, {sum(1 for r in rows if r['commodity'] == c)}, '[{vw[0]},{tw[0]})', '[{tw[0]},{tw[1]}]', {q(json.dumps(res))}::jsonb, {vs['improvement_pct']}, {str(sig).lower()}, {q(json.dumps(rf))}::jsonb, {q(desc)}) on conflict (model_id) do nothing;")
    models[c] = (i, status)

sid = {(s['location'], s['psa_commodity']): s['id'] for s in series.values()}
fr = [f for f in fc if models[f['commodity']][1] == 'active']
head.append("insert into public.price_forecasts (series_id, model_id, origin_month, target_month, horizon, last_price, predicted_price, low_price, high_price) values")
head.append(",\n".join(f"({sid[(f['location'], f['psa_commodity'])]}, {models[f['commodity']][0]}, '{f['origin_month']}', '{f['target_month']}', {f['horizon']}, {f['last_price']}, {f['predicted_price']}, {min(float(f['low_price']), float(f['predicted_price']))}, {max(float(f['high_price']), float(f['predicted_price']))})" for f in fr) + "\non conflict do nothing;")
head.append("commit;")
head.append(f"select (select count(*) from public.price_series) as series_expected_{len(series)}, (select count(*) from public.price_models) as models_expected_4, (select count(*) from public.price_forecasts) as forecasts_expected_{len(fr)};")
open(f'{SQL}/21b_price_data_part1.sql', 'w').write("\n".join(head) + "\n")

# historical prices, in parts of ~10,000 rows
key = {(r['source_code'], r['location'], r['psa_commodity']): series[(r['source_code'], r['location'], r['psa_commodity'])]['id'] for r in rows}
vals = [f"({key[(r['source_code'], r['location'], r['psa_commodity'])]},'{r['period_month']}',{r['price']},{'true' if r['is_preliminary'] == 'True' else 'false'})" for r in rows]
parts = [vals[i:i + 10000] for i in range(0, len(vals), 10000)]
for n, part in enumerate(parts, start=2):
    body = [f"-- eFarm 21b part {n} of {len(parts) + 1}: historical PSA farmgate prices ({len(part)} rows). Run after part 1.", "begin;",
            "insert into public.historical_prices (series_id, period_month, price, is_preliminary) values", ",\n".join(part), "on conflict (series_id, period_month) do nothing;", "commit;",
            f"select count(*) as historical_prices_so_far, 'expected {len(rows)} after all parts' as note from public.historical_prices;"]
    open(f'{SQL}/21b_price_data_part{n}.sql', 'w').write("\n".join(body) + "\n")
# checksums for verification after import
chk = {c: {'rows': sum(1 for r in rows if r['commodity'] == c), 'sum': round(sum(float(r['price']) for r in rows if r['commodity'] == c), 2)} for c in CAT}
json.dump({'series': len(series), 'historical_prices': len(rows), 'forecasts': len(fr), 'per_crop': chk}, open(f'{SQL}/expected_counts.json', 'w'), indent=1)
print(json.dumps({'series': len(series), 'rows': len(rows), 'forecasts': len(fr), 'parts': len(parts) + 1, 'models': {c: v for c, v in models.items()}}))
