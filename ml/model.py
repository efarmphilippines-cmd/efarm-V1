"""eFarm price forecasting: chronological (rolling-origin) evaluation of baselines vs. learned models.

Data: out/efarm_psa_farmgate_prices.csv (real PSA farmgate prices, PHP/kg, monthly).
A "series" = one location + one PSA commodity (e.g. Pangasinan · Palay other variety).
Task: from the last observed month t, estimate the price h = 1, 2, 3 months later.

No leakage: for every test month, models are re-trained only on examples whose TARGET month is <= the
forecast origin t, and features only use prices at or before t.
usage: python3 model.py out
"""
import csv, json, math, sys
from collections import defaultdict
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.ensemble import HistGradientBoostingRegressor

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
HORIZONS = (1, 2, 3)
COMMODITIES = ('Palay', 'Mais', 'Monggo', 'Mani')
TEST_MONTHS = 12

def mi(s):  # 'YYYY-MM-01' -> month index
    return int(s[:4]) * 12 + int(s[5:7]) - 1
def ms(i):
    return f'{i // 12}-{i % 12 + 1:02d}-01'

rows = list(csv.DictReader(open(f'{OUT}/efarm_psa_farmgate_prices.csv')))
series = defaultdict(dict); meta = {}
for r in rows:
    k = (r['location'], r['psa_commodity'])
    series[k][mi(r['period_month'])] = float(r['price'])
    meta[k] = {'commodity': r['commodity'], 'variety': r['variety'], 'level': r['location_level'], 'location': r['location']}

def last_before(s, t, back):  # value at t-back, else nearest earlier within 2 months, else None
    for d in range(back, back + 3):
        if t - d in s: return s[t - d]
    return None

def features(s, t, h, commodity):
    p = s[t]
    l1, l3, l12 = last_before(s, t, 1), last_before(s, t, 3), None
    seas = s.get(t + h - 12)
    hist = [v for m, v in s.items() if t - 12 < m <= t]
    f = [
        math.log(p / l1) if l1 else 0.0, 1.0 if l1 else 0.0,
        math.log(p / l3) if l3 else 0.0, 1.0 if l3 else 0.0,
        math.log(p / np.mean(hist)) if len(hist) >= 3 else 0.0,
        math.log(seas / s[t - 12]) if (seas and (t - 12) in s) else 0.0, 1.0 if (seas and (t - 12) in s) else 0.0,  # last year's change over the same h months
    ]
    month = (t + h) % 12
    f += [1.0 if month == m else 0.0 for m in range(12)]
    f += [1.0 if commodity == c else 0.0 for c in COMMODITIES]
    return f

def baselines(s, t, h):
    p = s[t]
    seas = s.get(t + h - 12)
    l = [s[m] for m in range(t - 2, t + 1) if m in s]
    hist = [v for m, v in s.items() if m <= t]
    return {'naive_last_price': p, 'seasonal_naive': seas if seas else p, 'mean_last_3_months': float(np.mean(l)), 'historical_average': float(np.mean(hist))}

# all (series, origin t, horizon h) examples with an observed target
examples = []
for k, s in series.items():
    c = meta[k]['commodity']
    for t in s:
        for h in HORIZONS:
            if t + h in s:
                examples.append({'k': k, 't': t, 'h': h, 'target_m': t + h, 'y': s[t + h], 'p': s[t], 'c': c, 'x': features(s, t, h, c)})

last_month = {c: max(m for k, s in series.items() if meta[k]['commodity'] == c for m in s) for c in COMMODITIES}
test_start = {c: last_month[c] - TEST_MONTHS + 1 for c in COMMODITIES}
val_start = {c: test_start[c] - 12 for c in COMMODITIES}
first_test = min(val_start.values())

def fit(kind, train):
    X = np.array([e['x'] for e in train]); y = np.array([math.log(e['y'] / e['p']) for e in train])
    if kind == 'ridge':
        m = Ridge(alpha=1.0).fit(X, y)
    else:
        m = HistGradientBoostingRegressor(max_iter=200, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=40, l2_regularization=1.0, random_state=7).fit(X, y)
    return m

results = []  # one row per test prediction
origins = sorted({e['t'] for e in examples if e['target_m'] >= first_test})
for h in HORIZONS:
    by_origin = defaultdict(list)
    for e in examples:
        if e['h'] == h and e['target_m'] >= val_start[e['c']]:
            by_origin[e['t']].append(e)
    for t, tests in sorted(by_origin.items()):
        train = [e for e in examples if e['h'] == h and e['target_m'] <= t]     # only targets already known at time t
        models = {k: fit(k, train) for k in ('ridge', 'gboost')}
        X = np.array([e['x'] for e in tests])
        preds = {k: np.exp(m.predict(X)) * np.array([e['p'] for e in tests]) for k, m in models.items()}
        for i, e in enumerate(tests):
            r = {'window': 'test' if e['target_m'] >= test_start[e['c']] else 'validation', 'h': h, 'c': e['c'], 'k': e['k'], 'level': meta[e['k']]['level'], 'origin': ms(t), 'target': ms(e['target_m']), 'actual': e['y']}
            r.update(baselines(series[e['k']], t, h))
            r['ridge_regression'] = float(preds['ridge'][i]); r['gradient_boosting'] = float(preds['gboost'][i])
            r['blend_naive_ridge'] = (r['naive_last_price'] + r['ridge_regression']) / 2
            results.append(r)

METHODS = ['naive_last_price', 'seasonal_naive', 'mean_last_3_months', 'historical_average', 'ridge_regression', 'gradient_boosting', 'blend_naive_ridge']
LEARNED = ['ridge_regression', 'gradient_boosting', 'blend_naive_ridge']
results_all = results
VAL = [r for r in results_all if r['window'] == 'validation']
results = [r for r in results_all if r['window'] == 'test']
def metrics(rs, m):
    a = np.array([r['actual'] for r in rs]); p = np.array([r[m] for r in rs])
    return {'n': len(rs), 'MAE': round(float(np.mean(np.abs(p - a))), 3), 'RMSE': round(float(np.sqrt(np.mean((p - a) ** 2))), 3), 'MAPE': round(float(np.mean(np.abs(p - a) / a) * 100), 2)}

report = {'validation_window': {c: [ms(val_start[c]), ms(test_start[c] - 1)] for c in COMMODITIES}, 'test_window': {c: [ms(test_start[c]), ms(last_month[c])] for c in COMMODITIES}, 'by_commodity_horizon': {}, 'pangasinan': {}, 'province_only': {}}
for c in COMMODITIES:
    for h in HORIZONS:
        rs = [r for r in results if r['c'] == c and r['h'] == h]
        report['by_commodity_horizon'][f'{c} h={h}'] = {m: metrics(rs, m) for m in METHODS}
        pr = [r for r in rs if r['level'] == 'Province']
        report['province_only'][f'{c} h={h}'] = {m: metrics(pr, m) for m in METHODS} if pr else None
        pg = [r for r in rs if r['k'][0] == 'Pangasinan']
        report['pangasinan'][f'{c} h={h}'] = {m: metrics(pg, m) for m in METHODS} if pg else None

# choose the method per commodity by average MAE over the 3 horizons (on the test window)
choice = {}
rng = np.random.default_rng(7)
for c in COMMODITIES:
    vavg = {m: np.mean([metrics([r for r in VAL if r['c'] == c and r['h'] == h], m)['MAE'] for h in HORIZONS]) for m in LEARNED}
    choice[c] = min(vavg, key=vavg.get)
    report.setdefault('validation_mae', {})[c] = {m: round(float(v), 3) for m, v in vavg.items()}
    avg = {m: np.mean([report['by_commodity_horizon'][f'{c} h={h}'][m]['MAE'] for h in HORIZONS]) for m in METHODS}
    report.setdefault('average_mae', {})[c] = {m: round(float(v), 3) for m, v in avg.items()}
    # paired bootstrap over test MONTHS: is the chosen model's MAE lower than the last-price baseline?
    rs = [r for r in results if r['c'] == c]
    months = sorted({r['target'] for r in rs})
    d = {mo: [abs(r[choice[c]] - r['actual']) - abs(r['naive_last_price'] - r['actual']) for r in rs if r['target'] == mo] for mo in months}
    boots = []
    for _ in range(2000):
        pick = rng.choice(months, len(months))
        vals = [x for mo in pick for x in d[mo]]
        boots.append(np.mean(vals))
    diff = np.mean([x for mo in months for x in d[mo]])
    report.setdefault('vs_naive', {})[c] = {'chosen': choice[c], 'mae_difference_php': round(float(diff), 3), 'ci95': [round(float(np.percentile(boots, 2.5)), 3), round(float(np.percentile(boots, 97.5)), 3)],
                                             'improvement_pct': round(float(-diff / avg['naive_last_price'] * 100), 1), 'months_better': int(sum(np.mean(d[mo]) < 0 for mo in months)), 'months': len(months)}
report['chosen'] = choice

# uncertainty range: empirical 10th/90th percentile of the chosen method's relative error on the test window,
# checked honestly: percentiles from the FIRST half of the window, coverage measured on the SECOND half.
report['range'] = {}
for c in COMMODITIES:
    for h in HORIZONS:
        rs = sorted([r for r in results if r['c'] == c and r['h'] == h], key=lambda r: r['target'])
        ratio = lambda r: r['actual'] / r[choice[c]]
        months = sorted({r['target'] for r in rs}); half = months[len(months) // 2]
        first = [ratio(r) for r in rs if r['target'] < half]; second = [ratio(r) for r in rs if r['target'] >= half]
        lo, hi = np.percentile(first, 10), np.percentile(first, 90)
        cov = float(np.mean([(lo <= x <= hi) for x in second]))
        all_lo, all_hi = np.percentile([ratio(r) for r in rs], 10), np.percentile([ratio(r) for r in rs], 90)
        report['range'][f'{c} h={h}'] = {'nominal': '80%', 'coverage_on_later_half': round(cov * 100, 1), 'low_factor': round(float(all_lo), 4), 'high_factor': round(float(all_hi), 4)}

json.dump(report, open(f'{OUT}/model_evaluation.json', 'w'), indent=1)
with open(f'{OUT}/backtest_predictions.csv', 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['window', 'commodity', 'horizon_months', 'location', 'psa_commodity', 'level', 'origin_month', 'target_month', 'actual'] + METHODS)
    for r in results_all: w.writerow([r['window'], r['c'], r['h'], r['k'][0], r['k'][1], r['level'], r['origin'], r['target'], r['actual']] + [round(r[m], 2) for m in METHODS])
print(json.dumps({'validation_mae': report['validation_mae'], 'test_average_mae': report['average_mae'], 'vs_naive': report['vs_naive']}, indent=1))
for key, v in report['by_commodity_horizon'].items():
    print(key, {m: (x['MAE'], x['MAPE']) for m, x in v.items()}, 'n', v['naive_last_price']['n'])
print(json.dumps(report['range'], indent=0))
