"""Train the final models on ALL available data and produce 1–3 month forecasts for every series that is up to date.

The method for each crop is the one chosen on the VALIDATION window in model.py (out/model_evaluation.json).
The 80% range uses the test-window error spread of that method (low_factor / high_factor).
usage: python3 train_final.py out
"""
import csv, json, math, pickle, sys
from datetime import date
import numpy as np
import model as M   # re-uses the data loading + features (running it re-runs the evaluation, ~20 s)

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
ev = json.load(open(f'{OUT}/model_evaluation.json'))
choice = ev['chosen']
models = {}
for h in M.HORIZONS:
    train = [e for e in M.examples if e['h'] == h]
    models[('ridge', h)] = M.fit('ridge', train)
    models[('gboost', h)] = M.fit('gboost', train)

forecasts = []
for k, s in M.series.items():
    c = M.meta[k]['commodity']
    t = max(s)
    if t < M.last_month[c] - 2 or len(s) < 12:   # stale series, or fewer than 12 months of history: no forecast
        continue
    for h in M.HORIZONS:
        x = np.array([M.features(s, t, h, c)])
        ridge = float(math.exp(models[('ridge', h)].predict(x)[0]) * s[t])
        gb = float(math.exp(models[('gboost', h)].predict(x)[0]) * s[t])
        pred = {'ridge_regression': ridge, 'gradient_boosting': gb, 'blend_naive_ridge': (s[t] + ridge) / 2, 'naive_last_price': s[t]}[choice[c]]
        rng = ev['range'][f'{c} h={h}']
        forecasts.append({'location': k[0], 'psa_commodity': k[1], 'commodity': c, 'origin_month': M.ms(t), 'target_month': M.ms(t + h), 'horizon': h,
                          'last_price': s[t], 'predicted_price': round(pred, 2), 'low_price': round(pred * rng['low_factor'], 2), 'high_price': round(pred * rng['high_factor'], 2),
                          'method': choice[c]})

with open(f'{OUT}/price_forecasts.csv', 'w', newline='') as fh:
    w = csv.DictWriter(fh, fieldnames=list(forecasts[0].keys())); w.writeheader(); w.writerows(forecasts)

# the trained model objects (supporting files) + a readable description of the ridge model
pickle.dump({'models': models, 'chosen': choice, 'feature_names': FEATURES if (FEATURES := [
    'log(p_t/p_t-1)', 'has_t-1', 'log(p_t/p_t-3)', 'has_t-3', 'log(p_t/mean_12m)', 'log change same h months last year', 'has_last_year',
] + [f'target_month_{m + 1}' for m in range(12)] + [f'crop_{c}' for c in M.COMMODITIES]) else None, 'trained_on': str(date.today())}, open(f'{OUT}/efarm_price_models.pkl', 'wb'))
desc = {}
for h in M.HORIZONS:
    r = models[('ridge', h)]
    desc[f'ridge h={h}'] = {'intercept': round(float(r.intercept_), 6), 'coefficients': {n: round(float(v), 6) for n, v in zip(FEATURES, r.coef_)}}
json.dump({'target': 'log(price[t+h] / price[t])', 'chosen_per_crop': choice, 'ridge': desc, 'gboost': 'HistGradientBoostingRegressor(max_iter=200, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=40, l2_regularization=1.0) — see efarm_price_models.pkl',
           'training_examples': {f'h={h}': sum(1 for e in M.examples if e['h'] == h) for h in M.HORIZONS}}, open(f'{OUT}/model_description.json', 'w'), indent=1)
print('forecast rows', len(forecasts), 'series', len({(f['location'], f['psa_commodity']) for f in forecasts}))
for f in forecasts:
    if f['location'] == 'Pangasinan':
        print(f)
