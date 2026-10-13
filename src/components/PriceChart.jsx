import { peso } from '../lib/pricing'

// Line chart of recorded market prices, drawn with plain SVG (no extra library).
// Figma: Products > "Price Prediction Results" chart.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayLabel(isoDate) {
  const month = MONTHS[Number(isoDate.slice(5, 7)) - 1]
  return `${month} ${Number(isoDate.slice(8, 10))}`
}

function monthLabel(isoDate) {
  return `${MONTHS[Number(isoDate.slice(5, 7)) - 1]} ${isoDate.slice(2, 4)}`
}

// points: [{ date: 'YYYY-MM-DD', price }], period: 'weekly' | 'monthly', unit: 'kg' | 'sack' | 'cavan'
export default function PriceChart({ points, period = 'weekly', unit = 'kg' }) {
  const label = period === 'monthly' ? monthLabel : dayLabel
  const unitLabel = unit.charAt(0).toUpperCase() + unit.slice(1)
  const width = 620
  const height = 380
  const left = 56
  const right = 36
  const top = 40
  const bottom = 44

  const highest = Math.max(...points.map((p) => p.price))
  const step = highest > 2000 ? 500 : highest > 600 ? 100 : highest > 60 ? 20 : 10
  const maxY = Math.ceil((highest * 1.1) / step) * step
  const ticks = []
  for (let value = 0; value <= maxY; value += step) ticks.push(value)

  // One point is drawn in the middle; several are spread evenly
  const x = (index) =>
    points.length === 1 ? (left + width - right) / 2 : left + (index * (width - left - right)) / (points.length - 1)
  const y = (value) => top + (1 - value / maxY) * (height - top - bottom)
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i)} ${y(p.price)}`).join(' ')
  const peakIndex = points.findIndex((p) => p.price === highest)

  return (
    <figure className="price-chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Market price per ${unit} over time`}>
        <text x={left - 44} y={top - 20} fontSize="13">₱ /{unitLabel}</text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="#cfcab0" />
            <text x={left - 12} y={y(t) + 4} fontSize="13" textAnchor="end">{t}</text>
          </g>
        ))}
        <line x1={left} x2={left} y1={top} y2={height - bottom} stroke="#000" strokeWidth="2" />
        <line x1={left} x2={width - right} y1={height - bottom} y2={height - bottom} stroke="#000" strokeWidth="2" />
        <path d={path} fill="none" stroke="var(--green)" strokeWidth="2.5" />
        {points.map((p, i) => (
          <g key={`${p.date}-${i}`}>
            <circle cx={x(i)} cy={y(p.price)} r="5" fill="var(--green)">
              <title>{`${label(p.date)}: ${peso(p.price)}/${unit}`}</title>
            </circle>
            <text x={x(i)} y={height - bottom + 24} fontSize="13" textAnchor="middle">{label(p.date)}</text>
          </g>
        ))}
        {/* Callout on the highest point, like the Figma label "May 26 ₱49.00/Kg" */}
        <g transform={`translate(${Math.min(x(peakIndex) - 50, width - right - 100)}, ${Math.max(y(highest) - 52, 2)})`}>
          <rect width="100" height="38" rx="6" fill="#fff" stroke="#999" />
          <text x="50" y="16" fontSize="12" textAnchor="middle">{label(points[peakIndex].date)}</text>
          <text x="50" y="31" fontSize="12" textAnchor="middle" fontWeight="600">{peso(highest)}/{unitLabel}</text>
        </g>
      </svg>
      {/* Same numbers as a table for screen readers */}
      <table className="sr-only">
        <caption>Market price per {unit}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={`${p.date}-${p.price}`}><th>{label(p.date)}</th><td>{peso(p.price)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
