import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/AuthContext'
import FarmerNav, { Icon } from '../components/FarmerNav'
import { fetchMyOrders, orderNumber, formatDateTime } from '../lib/orders'
import { peso } from '../lib/pricing'
import { PaymentBadge, StatusBadge } from '../components/OrderBits'
import { salesSummary, salesByPeriod, salesByProduct, unitsText, isSale, saleDate } from '../lib/sales'
import '../components/ConsumerPages.css'
import './FarmerSales.css'

// Sales and Earnings (farmers) — /farmer/sales
// Only the farmer's OWN orders are read (the database allows nothing else).
// A sale = an order that is Completed AND Paid. These are GROSS sales: eFarm does not record
// the farmer's costs (seeds, fertilizer, labour, transport), so nothing here is called profit.
const PERIODS = [
  { key: 'day', label: 'Daily', note: 'last 14 days' },
  { key: 'week', label: 'Weekly', note: 'last 12 weeks' },
  { key: 'month', label: 'Monthly', note: 'last 12 months' },
  { key: 'year', label: 'Yearly', note: 'last 5 years' },
]

export default function FarmerSales() {
  const { profile } = useAuth()
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState(false)
  const [period, setPeriod] = useState('month')
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    fetchMyOrders('farmer', profile.user_id).then(setOrders).catch(() => setError(true))
  }, [profile.user_id])

  const summary = useMemo(() => (orders ? salesSummary(orders) : null), [orders])
  const series = useMemo(() => (orders ? salesByPeriod(orders, period) : []), [orders, period])
  const products = useMemo(() => (orders ? salesByProduct(orders) : []), [orders])
  const history = useMemo(() => (orders ? orders.filter(isSale).sort((a, b) => new Date(saleDate(b)) - new Date(saleDate(a))) : []), [orders])
  const recent = useMemo(() => (orders ? [...orders].sort((a, b) => new Date(b.paid_at || b.payment_submitted_at || b.order_date) - new Date(a.paid_at || a.payment_submitted_at || a.order_date)).slice(0, 6) : []), [orders])

  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell fs">
        <FarmerNav />
        <header className="fm-head">
          <div>
            <p className="fm-head__kicker">{profile.farm_name || 'My farm'}</p>
            <h1>Sales and Earnings</h1>
            <p className="fm-head__lead">Money from orders that are <strong>completed and paid</strong>. Pending, unpaid and cancelled orders are not counted.</p>
          </div>
        </header>

        {error && <p className="cf-note cf-note--error">Your sales could not be loaded. Please refresh the page.</p>}
        {!orders && !error && <p className="page-message">Loading your sales…</p>}

        {summary && (
          <>
            <section className="fs-tiles" aria-label="Summary">
              <Tile tone="green" icon="peso" label="Total sales (gross)" value={peso(summary.grossSales)}
                note={`${summary.salesCount} completed & paid ${summary.salesCount === 1 ? 'order' : 'orders'}`} />
              <Tile icon="done" label="Completed orders" value={summary.completedOrders}
                note={summary.completedUnpaid ? `${summary.completedUnpaid} still unpaid` : 'All paid'} />
              <Tile icon="box" label="Products sold" value={unitsText(summary.units)} note="From completed & paid orders" small />
              <Tile icon="check" label="Verified payments" value={peso(summary.verifiedAmount)} note={`${summary.verifiedCount} ${summary.verifiedCount === 1 ? 'order' : 'orders'} marked paid`} />
              <Tile tone="warn" icon="clock" label="Pending payments" value={peso(summary.pendingAmount)}
                note={summary.pendingCount ? `${summary.pendingCount} unpaid${summary.forVerification ? ` · ${summary.forVerification} for verification` : ''}` : 'Nothing waiting'}
                to={summary.pendingCount ? '/farmer/orders' : null} />
            </section>
            <p className="fs-gross-note">
              <Icon name="eye" />
              <span><strong>Total sales are gross earnings,</strong> before your own costs (seeds, fertilizer, labor, transport). eFarm does not record those costs, so this is not your profit.</span>
            </p>

            <section className="cf-card fs-card" aria-labelledby="fs-chart-title">
              <div className="fs-card__head">
                <div>
                  <h2 id="fs-chart-title">Sales over time</h2>
                  <p className="cf-hint">{PERIODS.find((p) => p.key === period).note} · completed & paid orders, by completion date</p>
                </div>
                <div className="fs-seg" role="tablist" aria-label="Group sales by">
                  {PERIODS.map((p) => (
                    <button key={p.key} type="button" role="tab" aria-selected={period === p.key} className={period === p.key ? 'is-on' : ''} onClick={() => setPeriod(p.key)}>{p.label}</button>
                  ))}
                </div>
              </div>
              <BarChart points={series} />
              <details className="fs-table-view">
                <summary>Show as a table</summary>
                <table className="fs-table">
                  <thead><tr><th>Period</th><th>Orders</th><th>Sales</th></tr></thead>
                  <tbody>{series.map((b) => <tr key={b.key}><td>{b.label}</td><td>{b.orders}</td><td>{peso(b.total)}</td></tr>)}</tbody>
                </table>
              </details>
            </section>

            <div className="fs-grid">
              <section className="cf-card fs-card" aria-labelledby="fs-best">
                <h2 id="fs-best">Best-selling products</h2>
                {products.length === 0 ? <p className="cf-hint">No completed and paid sales yet.</p> : (
                  <table className="fs-table">
                    <thead><tr><th>Product</th><th>Sold</th><th>Sales</th></tr></thead>
                    <tbody>
                      {products.slice(0, 6).map((r) => (
                        <tr key={r.name + r.unit}><td>{r.name}<span className="fs-sub">{r.orders} {r.orders === 1 ? 'order' : 'orders'}</span></td><td>{r.quantity.toLocaleString('en-PH')} {r.unit}</td><td>{peso(r.total)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="cf-card fs-card" aria-labelledby="fs-recent">
                <h2 id="fs-recent">Recent transactions</h2>
                {recent.length === 0 ? <p className="cf-hint">No orders yet.</p> : (
                  <ul className="fs-recent">
                    {recent.map((o) => (
                      <li key={o.order_id}>
                        <Link to={`/farmer/orders/view?id=${o.order_id}`}>{orderNumber(o.order_id)}</Link>
                        <span className="fs-sub">{formatDateTime(o.paid_at || o.payment_submitted_at || o.order_date)}</span>
                        <span className="fs-recent__amt">{peso(o.total_amount)}</span>
                        <span className="fs-recent__badges"><StatusBadge status={o.order_status} /> <PaymentBadge status={o.payment_status} order={o} /></span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className="cf-card fs-card" aria-labelledby="fs-history">
              <h2 id="fs-history">Sales history</h2>
              {history.length === 0 ? <p className="cf-hint">Your completed and paid orders will appear here.</p> : (
                <>
                  <div className="fs-table-wrap">
                    <table className="fs-table">
                      <thead><tr><th>Date</th><th>Order</th><th>Products</th><th>Payment</th><th>Amount</th></tr></thead>
                      <tbody>
                        {(showAll ? history : history.slice(0, 10)).map((o) => (
                          <tr key={o.order_id}>
                            <td>{formatDateTime(saleDate(o))}</td>
                            <td><Link to={`/farmer/orders/view?id=${o.order_id}`}>{orderNumber(o.order_id)}</Link></td>
                            <td>{o.order_items.map((i) => `${i.products?.product_name ?? 'Product'} × ${i.quantity} ${i.products?.unit ?? ''}`).join(', ')}</td>
                            <td>{o.payment_method === 'GCash' ? 'GCash' : 'Cash'}</td>
                            <td>{peso(o.total_amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot><tr><td colSpan={4}>Total ({history.length} {history.length === 1 ? 'sale' : 'sales'})</td><td>{peso(summary.grossSales)}</td></tr></tfoot>
                    </table>
                  </div>
                  {history.length > 10 && <button type="button" className="cf-link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${history.length}`}</button>}
                </>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}

function Tile({ icon, label, value, note, tone = '', to, small }) {
  const body = (
    <>
      <span className="fs-tile__icon"><Icon name={icon} size={16} /></span>
      <span className="fs-tile__label">{label}</span>
      <strong className={small ? 'fs-tile__value fs-tile__value--small' : 'fs-tile__value'}>{value}</strong>
      <span className="fs-tile__note">{note}</span>
    </>
  )
  return to ? <Link to={to} className={`fs-tile fs-tile--${tone}`}>{body}</Link> : <div className={`fs-tile fs-tile--${tone}`}>{body}</div>
}

// One series (sales in pesos) as thin bars with rounded tops, a recessive grid and a hover tooltip.
export function BarChart({ points }) {
  const [hover, setHover] = useState(null)
  const W = 640, H = 220, L = 56, R = 8, T = 12, B = 30
  const max = Math.max(...points.map((p) => p.total), 0)
  const step = niceStep(max)
  const top = Math.max(step * Math.ceil(max / step), step)
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
  const slot = (W - L - R) / points.length
  const bw = Math.min(28, slot * 0.6)
  const y = (v) => T + (H - T - B) * (1 - v / top)
  const every = points.length > 12 ? 2 : 1
  if (max === 0) return <p className="fs-empty">No completed and paid sales in this period yet.</p>
  return (
    <div className="fs-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Sales per period. Highest: ${peso(max)}.`} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? 'fs-axis' : 'fs-gridline'} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fs-tick">{short(v)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const x = L + slot * i + (slot - bw) / 2
          const h = Math.max(0, y(0) - y(p.total))
          const r = Math.min(4, h / 2, bw / 2)
          return (
            <g key={p.key} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}
              aria-label={`${p.label}: ${peso(p.total)}, ${p.orders} ${p.orders === 1 ? 'order' : 'orders'}`}>
              <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill="transparent" />
              {h > 0 && <path d={`M${x},${y(0)} V${y(0) - h + r} Q${x},${y(0) - h} ${x + r},${y(0) - h} H${x + bw - r} Q${x + bw},${y(0) - h} ${x + bw},${y(0) - h + r} V${y(0)} Z`} className={hover === i ? 'fs-bar is-on' : 'fs-bar'} />}
              {i % every === 0 && <text x={L + slot * i + slot / 2} y={H - 10} textAnchor="middle" className="fs-tick">{p.label}</text>}
            </g>
          )
        })}
      </svg>
      {hover != null && (
        <div className="fs-tip" style={{ left: `${((L + slot * hover + slot / 2) / W) * 100}%` }} role="status">
          <strong>{peso(points[hover].total)}</strong>
          <span>{points[hover].label} · {points[hover].orders} {points[hover].orders === 1 ? 'order' : 'orders'}</span>
        </div>
      )}
    </div>
  )
}

function niceStep(max) {
  if (max <= 0) return 100
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const n = raw / mag
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag
}

function short(v) {
  if (v >= 1e6) return `₱${(v / 1e6).toFixed(v % 1e6 ? 1 : 0)}M`
  if (v >= 1e3) return `₱${(v / 1e3).toFixed(v % 1e3 ? 1 : 0)}k`
  return `₱${v}`
}
