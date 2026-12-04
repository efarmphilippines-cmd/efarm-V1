"""Build the cleaned eFarm historical price dataset from the two PSA OpenSTAT Excel exports.

Sources (Philippine Statistics Authority, OpenSTAT, CC BY — https://openstat.psa.gov.ph/Terms):
  2M4AFN01  Cereals: Farmgate Prices by Geolocation, Commodity, Year and Period          (latest update 2026-11-13)
  2M4AFN03  Beans and Legumes: Farmgate Prices by Geolocation, Commodity, Year and Period

Every row in the output is one value published by PSA. Nothing is generated, filled in or interpolated.
usage: python3 build_dataset.py <cereals.xlsx> <beans.xlsx> <out_dir>
"""
import csv, json, re, sys, statistics
from collections import Counter, defaultdict
from parse_psa import parse

MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
SOURCES = {
    '2M4AFN01': {'title': 'Cereals: Farmgate Prices by Geolocation, Commodity, Year and Period', 'survey': 'Farm Price Survey (FPS), PSA',
                 'url': 'https://openstat.psa.gov.ph/PXWeb/pxweb/en/DB/DB__2M__NFG/0032M4AFN01.px/', 'preliminary_note': 'October 2026 for Palay and 3rd Quarter 2026 for Corn are preliminary'},
    '2M4AFN03': {'title': 'Beans and Legumes: Farmgate Prices by Geolocation, Commodity, Year and Period', 'survey': 'Crops Production Survey (CrPS), PSA',
                 'url': 'https://openstat.psa.gov.ph/PXWeb/pxweb/en/DB/DB__2M__NFG/0032M4AFN03.px/', 'preliminary_note': '3rd Quarter 2026 is preliminary'},
}

# eFarm category  <-  PSA commodity (only these; green/fresh corn is a different product and is left out)
def efarm_category(psa):
    if psa.startswith('Palay [Paddy]'): return 'Palay'
    if psa.startswith('Corngrain [Maize]'): return 'Mais'
    if psa.startswith('Mongo [Mungbean]'): return 'Monggo'
    if psa.startswith('Peanut'): return 'Mani'
    return None

def variety(psa):
    v = {
        'Palay [Paddy] Other Variety, dry (conv. to 14% mc)': 'Other variety, dry (14% moisture)',
        'Palay [Paddy] Fancy, dry (conv. to 14% mc)': 'Fancy, dry (14% moisture)',
        'Corngrain [Maize] Yellow, matured': 'Yellow corngrain, matured',
        'Corngrain [Maize] White, matured': 'White corngrain, matured',
        'Mongo [Mungbean], green, labo': 'Green, labo',
        'Mongo [Mungbean], green, shiny': 'Green, shiny',
        'Mongo [Mungbean], yellow, shiny': 'Yellow, shiny',
        'Mongo [Mungbean] yellow, labo': 'Yellow, labo',
        'Peanut, with shell, dry': 'With shell, dry',
        'Peanut, with shell, fresh': 'With shell, fresh',
        'Peanut, without shell, dry': 'Without shell, dry',
        'Peanut without shell, fresh': 'Without shell, fresh',
    }
    return v.get(psa, psa)

def clean_geo(g):
    g = re.sub(r'\s+\d+/\s*:?$', '', g.strip())        # footnote numbers " 3/"
    g = re.sub(r'\s+[a-z]/\s*:?$', '', g)               # footnote letters " a/"
    return g.rstrip(':').strip()

ROMAN = {'I', 'II', 'III', 'IV-A', 'IV-B', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII'}
KEEP = {'NCR', 'CAR', 'BARMM', 'NIR', 'MIMAROPA', 'CALABARZON', 'SOCCSKSARGEN'}
def nice_name(geo):
    alias = {'REGION XIII (Caraga)': 'Region XIII (Caraga)', 'Negros Island Region': 'Negros Island Region (NIR)', 'NEGROS ISLAND REGION': 'Negros Island Region (NIR)'}
    if geo in alias: return alias[geo]
    if geo == 'PHILIPPINES': return 'Philippines'
    if not geo.isupper(): return geo                     # provinces are already in normal case
    out = []
    for w in geo.split(' '):
        core = w.strip('()')
        if core in ROMAN or core in KEEP: out.append(w)
        else: out.append(w.capitalize() if not w.startswith('(') else '(' + w[1:].capitalize())
    return ' '.join(out).replace('Del ', 'del ').replace(' And ', ' and ').replace(' In ', ' in ')

def preliminary(code, year, month):
    if year != 2026: return False
    if code == '2M4AFN01': return month >= 7          # 3rd quarter 2026 corn / October palay (flag Jul–Oct conservatively)
    return 7 <= month <= 9                             # beans: 3rd quarter 2026

def main(cereals, beans, out):
    stages = Counter(); rows = []; removed = defaultdict(list)
    for code, path in (('2M4AFN01', cereals), ('2M4AFN03', beans)):
        title, cells, _ = parse(path)
        region = None
        stages[f'{code} cells in file (all commodities, all periods incl. Annual)'] += len(cells)
        for c in cells:
            if c['level'] <= 2:
                region = None if c['level'] == 0 else clean_geo(c['geo'])
            cat = efarm_category(c['commodity'])
            if not cat or c['period'] == 'Annual':
                continue
            stages['monthly cells for the 4 eFarm crops'] += 1
            v = c['value']
            if v in ('..', None, ''):
                stages['blank in source ("..", data not available)'] += 1; continue
            if not isinstance(v, (int, float)):
                stages['not a number'] += 1; removed['not a number'].append(c); continue
            if v <= 0:
                stages['zero price (no reported sale, treated as missing)'] += 1; continue
            m = MONTHS.index(c['period']) + 1
            level = {0: 'National', 2: 'Region'}.get(c['level'], 'Province')
            geo = clean_geo(c['geo'])
            rows.append({
                'record_key': f"{code}|{geo}|{c['commodity']}|{c['year']}-{m:02d}",
                'period_month': f"{c['year']}-{m:02d}-01", 'commodity': cat, 'variety': variety(c['commodity']),
                'psa_commodity': c['commodity'], 'location': nice_name(geo),
                'location_level': level, 'region': nice_name(region) if level == 'Province' and region else None,
                'price': round(float(v), 2), 'unit': 'kg', 'currency': 'PHP', 'price_type': 'Farmgate',
                'is_preliminary': preliminary(code, c['year'], m), 'source_code': code,
            })
    # duplicates (same place, commodity, month, source)
    seen = set(); uniq = []
    for r in rows:
        k2 = (r['location'], r['psa_commodity'], r['period_month'])
        if r['record_key'] in seen or k2 in seen:
            stages['duplicate records removed'] += 1; continue
        seen.add(r['record_key']); seen.add(k2); uniq.append(r)
    stages.setdefault('duplicate records removed', 0)
    # unrealistic values: outside 1/4 .. 4x the median of the same place + variety (flags typing errors only)
    groups = defaultdict(list)
    for r in uniq: groups[(r['location'], r['psa_commodity'])].append(r['price'])
    med = {k: statistics.median(v) for k, v in groups.items()}
    final = []
    for r in uniq:
        md = med[(r['location'], r['psa_commodity'])]
        if len(groups[(r['location'], r['psa_commodity'])]) >= 6 and not (md / 4 <= r['price'] <= md * 4):
            stages['unrealistic price removed (outside 1/4–4x of that series median)'] += 1
            removed['unrealistic'].append({k: r[k] for k in ('location', 'psa_commodity', 'period_month', 'price')} | {'series_median': md}); continue
        final.append(r)
    stages.setdefault('unrealistic price removed (outside 1/4–4x of that series median)', 0)
    stages['FINAL usable records'] = len(final)
    with open(f'{out}/efarm_psa_farmgate_prices.csv', 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(final[0].keys())); w.writeheader(); w.writerows(final)
    summary = {
        'stages': dict(stages),
        'by_commodity': Counter(r['commodity'] for r in final),
        'by_variety': Counter(f"{r['commodity']} – {r['variety']}" for r in final),
        'by_level': Counter(r['location_level'] for r in final),
        'by_commodity_level': Counter(f"{r['commodity']} / {r['location_level']}" for r in final),
        'period': {c: [min(r['period_month'] for r in final if r['commodity'] == c), max(r['period_month'] for r in final if r['commodity'] == c)] for c in ('Palay', 'Mais', 'Monggo', 'Mani')},
        'locations': len({r['location'] for r in final}),
        'preliminary': sum(r['is_preliminary'] for r in final),
        'pangasinan': Counter(f"{r['commodity']} – {r['variety']}" for r in final if r['location'] == 'Pangasinan'),
        'removed_unrealistic': removed['unrealistic'],
        'sources': SOURCES,
    }
    json.dump(summary, open(f'{out}/dataset_summary.json', 'w'), indent=1, default=dict)
    print(json.dumps({k: summary[k] for k in ('stages', 'by_commodity', 'by_level', 'period', 'locations', 'preliminary', 'pangasinan')}, indent=1, default=dict))
    print('removed unrealistic:', summary['removed_unrealistic'])

if __name__ == '__main__':
    main(*sys.argv[1:4])
