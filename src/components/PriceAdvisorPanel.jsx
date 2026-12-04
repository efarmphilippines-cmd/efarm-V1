import { useEffect, useMemo, useState } from 'react'
import ForecastChart from './ForecastChart'
import { peso } from '../lib/pricing'
import {
  useCropAdvisor, useSeriesDetail, pickSeries, accuracyFor, windowLabel, monthLabel, fetchRecordCount,
  PSA_SOURCE, METHOD_LABEL,
} from '../lib/priceForecasts'

// Products page › "Predictive Pricing Advisor" panel.
// Shows the PSA farmgate price history for the chosen crop, location and variety, and — when the
// crop's model passed testing — the estimate for the next 1–3 months with its likely range.
const RANGES = [
  { key: '12', label: 'Last 12 months', months: 12 },
  { key: '36', label: 'Last 3 years', months: 36 },
  { key: 'all', label: 'All PSA data', months: Infinity },
]

export default function PriceAdvisorPanel({ slug, cropName, hint }) {
  const advisor = useCropAdvisor(slug)
  const [location, setLocation] = useState('')
  const [variety, setVariety] = useState('')
  const [range, setRange] = useState('36')
  const [records, setRecords] = useState(null)

  useEffect(() => { fetchRecordCount().then(setRecords).catch(() => setRecords(null)) }, [])

  // reset the choices when the crop changes
  useEffect(() => {
    const first = pickSeries(advisor.series, slug)
    setLocation(first?.location ?? '')
    setVariety(first?.variety ?? '')
  }, [advisor.series, slug])

  const locations = useMemo(() => groupLocations(advisor.series), [advisor.series])
  const varieties = advisor.series.filter((s) => s.location === location)
  const series = varieties.find((s) => s.variety === variety) ?? pickSeries(varieties, slug)
  const model = advisor.model
  const detail = useSeriesDetail(series, model)

  const months = RANGES.find((r) => r.key === range).months
  const history = detail.history.slice(-months)
  const next = detail.forecasts[0]
  const acc = accuracyFor(model)
  const unit = series?.unit ?? 'kg'
  const noForecastReason = !series ? '' : model?.status !== 'active'
    ? `No estimate yet for ${cropName.toLowerCase()}: in testing, the model was not more accurate than simply using last month’s price (PSA’s records for this crop only start in 2024).`
    : !series.has_forecast ? 'No estimate for this location and variety: PSA has fewer than 12 months of prices for it, or none in the last 3 months.' : ''

  return (
    <>
      <div className="pricing__chart">
        <h3>Price Prediction Results: {cropName}</h3>
        {hint && <p className="pricing__hint">Choose a crop in <a href="#our-products">Our Products</a> to see its prices.</p>}
        {series && <p className="pricing__sub">{series.variety} · {series.location} · farmgate price per {unit}</p>}
        {advisor.status === 'loading' && <p className="empty-state">Loading PSA prices…</p>}
        {advisor.status === 'error' && <p className="empty-state">PSA prices could not be loaded right now.</p>}
        {advisor.status === 'ready' && !series && <p className="empty-state">No PSA prices are stored for {cropName} yet.</p>}
        {detail.status === 'loading' && series && <p className="empty-state">Loading price history…</p>}
        {detail.status === 'ready' && history.length > 0 && <ForecastChart history={history} forecasts={detail.forecasts} unit={unit} />}
      </div>
      <aside className="pricing__side">
        {advisor.status === 'ready' && series && (
          <div className="pricing__filters">
            <label className="sr-only" htmlFor="pa-location">Location</label>
            <select id="pa-location" className="pricing__select" value={location}
              onChange={(e) => { setLocation(e.target.value); setVariety('') }}>
              {locations.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.items.map((l) => <option key={l} value={l}>{l}</option>)}
                </optgroup>
              ))}
            </select>
            {varieties.length > 1 && (
              <>
                <label className="sr-only" htmlFor="pa-variety">Variety</label>
                <select id="pa-variety" className="pricing__select" value={series.variety} onChange={(e) => setVariety(e.target.value)}>
                  {varieties.map((v) => <option key={v.series_id} value={v.variety}>{v.variety}</option>)}
                </select>
              </>
            )}
            <label className="sr-only" htmlFor="pa-range">Time period</label>
            <select id="pa-range" className="pricing__select" value={range} onChange={(e) => setRange(e.target.value)}>
              {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </div>
        )}
        <div className="pricing__card">
          <p className="pricing__card-label">Latest PSA price</p>
          <p className="pricing__card-value">{series ? `${peso(series.latest_price)}/${unit}` : '—'}</p>
          {series && <p className="pricing__card-note">{monthLabel(series.latest_month)}{series.latest_is_preliminary ? ' (preliminary)' : ''}</p>}
        </div>
        <div className="pricing__card pricing__card--estimate">
          <p className="pricing__card-label">{next ? `Estimate for ${monthLabel(next.target_month)}` : 'Estimate'}</p>
          {next ? (
            <>
              <p className="pricing__card-value">{peso(next.predicted_price)}/{unit}</p>
              <p className="pricing__card-note">Likely {peso(next.low_price)} – {peso(next.high_price)}</p>
            </>
          ) : (
            <p className="pricing__card-value pricing__card-value--small">{series ? 'No estimate yet' : '—'}</p>
          )}
        </div>
        <div className="pricing__card pricing__card--tip">
          <img src="/images/products/icon-bulb.png" alt="" width="26" height="26" />
          <p>{next ? 'An estimate from past PSA prices, not a guaranteed price.' : noForecastReason || 'Prices from the Philippine Statistics Authority.'}</p>
          {model && (
            <details>
              <summary>How is this estimated?</summary>
              <p>
                Method: {METHOD_LABEL[model.method] ?? model.method}, trained on {Number(model.training_examples).toLocaleString('en-PH')} PSA
                {' '}{cropName.toLowerCase()} prices from all provinces and regions (data up to {monthLabel(model.data_until)}).
                It looks at the last 1–3 months of price changes, the price compared with its 12-month average, the same months last
                year, and the time of year.
              </p>
              {acc && (
                <p>
                  Tested on {windowLabel(acc.window)} (months it had not seen): its estimates 1 to 3 months ahead were off by
                  {' '}{peso(acc.mae)}/kg on average (about {acc.mape}%). Using last month’s price alone was off by {peso(acc.baselineMae)}/kg.
                  {model.status === 'active' && !model.significant ? ' The difference is small, so treat the estimate like last month’s price.' : ''}
                </p>
              )}
              {model.range_factors?.h1 && (
                <p>
                  The likely range is set to hold the real price 8 times out of 10. In the second half of the test it held it
                  {' '}{model.range_factors.h1.coverage_on_later_half}% of the time (1 month ahead). Prices can still move outside it.
                </p>
              )}
            </details>
          )}
        </div>
      </aside>
      {series && (
        <p className="pricing__source">
          Source: {PSA_SOURCE.name}, {PSA_SOURCE.what.toLowerCase()}. Used under the PSA <a href={PSA_SOURCE.terms} target="_blank" rel="noopener noreferrer">terms (CC BY)</a>.
          {' '}{series.months_of_data} months of data for this choice{records ? ` · ${records.toLocaleString('en-PH')} PSA price records in eFarm` : ''}.
        </p>
      )}
    </>
  )
}

function groupLocations(series) {
  const by = { National: new Set(), Region: new Set(), Province: new Set() }
  for (const s of series) by[s.location_level]?.add(s.location)
  const sorted = (set) => [...set].sort((a, b) => a.localeCompare(b))
  return [
    { label: 'Philippines', items: sorted(by.National) },
    { label: 'Regions', items: sorted(by.Region) },
    { label: 'Provinces', items: sorted(by.Province) },
  ].filter((g) => g.items.length)
}
