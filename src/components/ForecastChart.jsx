import { peso } from '../lib/pricing'
import { monthLabel } from '../lib/priceForecasts'

// PSA price history (solid line) + the model's estimate (dashed) with its 80% likely range (band).
// Plain SVG, like PriceChart. history: [{ month, price, preliminary }], forecasts: [{ target_month, predicted_price, low_price, high_price }]
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const short = (iso) => `${SHORT[Number(iso.slice(5, 7)) - 1]} ’${iso.slice(2, 4)}`
const idx = (iso) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1

export default function ForecastChart({ history, forecasts = [], unit = 'kg' }) {
  const width = 640
  const height = 340
  const left = 52
  const right = 30
  const top = 22
  const bottom = 40
  if (!history.length) return null

  const first = idx(history[0].month)
  const lastHist = history[history.length - 1]
  const lastIndex = Math.max(idx(lastHist.month), ...forecasts.map((f) => idx(f.target_month)))
  const span = Math.max(1, lastIndex - first)
  const x = (iso) => left + ((idx(iso) - first) / span) * (width - left - right)

  const values = [...history.map((h) => h.price), ...forecasts.flatMap((f) => [f.low_price, f.high_price])]
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const pad = Math.max((hi - lo) * 0.12, 1)
  const step = niceStep((hi - lo + 2 * pad) / 5)
  const minY = Math.max(0, Math.floor((lo - pad) / step) * step)
  const maxY = Math.ceil((hi + pad) / step) * step
  const y = (v) => top + (1 - (v - minY) / (maxY - minY)) * (height - top - bottom)
  const ticks = []
  for (let v = minY; v <= maxY + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100)

  // History drawn as segments, broken where PSA has no price for a month
  const segments = []
  let current = []
  history.forEach((h, i) => {
    if (i > 0 && idx(h.month) - idx(history[i - 1].month) > 1) { segments.push(current); current = [] }
    current.push(h)
  })
  segments.push(current)
  const line = (pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.month).toFixed(1)} ${y(p.price).toFixed(1)}`).join(' ')

  const est = forecasts.length ? [{ month: lastHist.month, price: lastHist.price, low: lastHist.price, high: lastHist.price },
    ...forecasts.map((f) => ({ month: f.target_month, price: f.predicted_price, low: f.low_price, high: f.high_price }))] : []
  const band = est.length
    ? `${est.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.month).toFixed(1)} ${y(p.high).toFixed(1)}`).join(' ')} ${[...est].reverse().map((p) => `L${x(p.month).toFixed(1)} ${y(p.low).toFixed(1)}`).join(' ')} Z`
    : ''

  // About 6 month labels along the bottom
  const every = Math.max(1, Math.ceil((span + 1) / 6))
  const labels = []
  for (let m = first; m <= lastIndex; m += every) labels.push(m)
  const isoOf = (m) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`
  const dots = history.length <= 40

  return (
    <figure className="price-chart forecast-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`PSA farmgate price per ${unit}${forecasts.length ? ' and the estimate for the next months' : ''}`}>
        <text x={4} y={12} fontSize="12" fill="currentColor">₱ per {unit}</text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="#e3dfca" />
            <text x={left - 8} y={y(t) + 4} fontSize="12" textAnchor="end" fill="#5d665b">{t % 1 ? t.toFixed(1) : t}</text>
          </g>
        ))}
        <line x1={left} x2={width - right} y1={height - bottom} y2={height - bottom} stroke="#8a8f80" />
        {labels.map((m) => (
          <text key={m} x={x(isoOf(m))} y={height - bottom + 20} fontSize="12" textAnchor="middle" fill="#5d665b">{short(isoOf(m))}</text>
        ))}
        {band && <path d={band} fill="rgba(51, 135, 58, 0.14)" stroke="none" />}
        {segments.map((seg, i) => <path key={i} d={line(seg)} fill="none" stroke="var(--green, #33873a)" strokeWidth="2" strokeLinejoin="round" />)}
        {est.length > 0 && <path d={line(est)} fill="none" stroke="#a15c00" strokeWidth="2" strokeDasharray="6 5" />}
        {history.map((h) => (
          <circle key={h.month} cx={x(h.month)} cy={y(h.price)} r={dots ? 3.5 : 6} fill={dots ? 'var(--green, #33873a)' : 'transparent'}>
            <title>{`${monthLabel(h.month)}: ${peso(h.price)}/${unit} (PSA${h.preliminary ? ', preliminary' : ''})`}</title>
          </circle>
        ))}
        {forecasts.map((f) => (
          <circle key={f.target_month} cx={x(f.target_month)} cy={y(f.predicted_price)} r="4.5" fill="#fff" stroke="#a15c00" strokeWidth="2">
            <title>{`${monthLabel(f.target_month)} estimate: ${peso(f.predicted_price)}/${unit} (likely ${peso(f.low_price)}–${peso(f.high_price)})`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="forecast-chart__legend">
        <span><i className="fc-key fc-key--psa" aria-hidden="true" />PSA price</span>
        {forecasts.length > 0 && <span><i className="fc-key fc-key--est" aria-hidden="true" />Estimate</span>}
        {forecasts.length > 0 && <span><i className="fc-key fc-key--band" aria-hidden="true" />Likely range (80%)</span>}
      </figcaption>
      <table className="sr-only">
        <caption>PSA farmgate price per {unit}, and estimates</caption>
        <tbody>
          {history.map((h) => <tr key={h.month}><th>{monthLabel(h.month)}</th><td>{peso(h.price)}</td></tr>)}
          {forecasts.map((f) => <tr key={f.target_month}><th>{monthLabel(f.target_month)} (estimate)</th><td>{peso(f.predicted_price)} (likely {peso(f.low_price)}–{peso(f.high_price)})</td></tr>)}
        </tbody>
      </table>
    </figure>
  )
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw))
  const n = raw / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}
