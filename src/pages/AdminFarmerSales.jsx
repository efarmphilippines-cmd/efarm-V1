import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel } from '../components/admin/AdminUi'
import { ChartIcon, SearchIcon, TractorIcon } from '../components/admin/AdminIcons'
import FarmerAvatar from '../components/FarmerAvatar'
import { BarChart } from './FarmerSales'
import { orderNumber, formatDateTime } from '../lib/orders'
import { farmLabel } from '../lib/adminReports'
import { peso } from '../lib/pricing'
import { salesSummary, salesByPeriod, salesInPeriod, unitsSold, unitsText, saleDate } from '../lib/sales'
import './FarmerSales.css'

// Farmer Sales Overview (admins) — /admin/farmer-sales
// Same rules as the farmers' own Sales & Earnings page (lib/sales.js):
// a sale = an order that is COMPLETED AND PAID; pending, unpaid and cancelled orders never count.
// These are gross sales (eFarm does not record farmers' costs), never "profit".
const PERIODS = [
  { key: 'day', label: 'Daily', span: 'Last 14 days' },
  { key: 'week', label: 'Weekly', span: 'Last 12 weeks' },
  { key: 'month', label: 'Monthly', span: 'Last 12 months' },
  { key: 'year', label: 'Yearly', span: 'Last 5 years' },
]

export default function AdminFarmerSales() {
  const { data } = useAdminData()
  const [params, setParams] = useSearchParams()
  const [period, setPeriod] = useState('month')
  const [search, setSearch] = useState('')
  const selected = params.get('farmer')
  const span = PERIODS.find((p) => p.key === period)

  const rows = useMemo(() => {
    const farmers = data.profiles.filter((p) => p.user_role === 'farmer' && (p.account_status === 'active' || data.orders.some((o) => o.farmer_id === p.user_id)))
    return farmers.map((f) => {
      const mine = data.orders.filter((o) => o.farmer_id === f.user_id)
      const inSpan = salesInPeriod(mine, period)
      const now = salesSummary(mine)
      return {
        farmer: f, name: farmLabel(f), orders: mine,
        sales: Math.round(inSpan.reduce((s, o) => s + Number(o.total_amount), 0) * 100) / 100,
        salesCount: inSpan.length, units: unitsSold(inSpan),
        pendingAmount: now.pendingAmount, pendingCount: now.pendingCount, allTime: now.grossSales,
      }
    }).sort((a, b) => b.sales - a.sales || b.allTime - a.allTime || a.name.localeCompare(b.name))
  }, [data, period])

  const total = Math.round(rows.reduce((s, r) => s + r.sales, 0) * 100) / 100
  const totalCount = rows.reduce((s, r) => s + r.salesCount, 0)
  const allOrders = data.orders
  const overall = useMemo(() => salesByPeriod(allOrders, period), [allOrders, period])
  const words = search.trim().toLowerCase()
  const shown = rows.filter((r) => !words || [r.farmer.full_name, r.farmer.farm_name, r.farmer.farm_barangay].some((v) => (v || '').toLowerCase().includes(words)))
  const best = Math.max(...rows.map((r) => r.sales), 0)
  const pick = rows.find((r) => r.farmer.user_id === selected)
  const choose = (id) => setParams(new URLSearchParams(id ? { farmer: id } : {}))

  return (
    <div className="admin-page">
      <PageHead title="Farmer Sales Overview" subtitle="Completed and paid orders per farmer. Gross sales, before the farmers' own costs; this is not profit." />

      <div className="admin-stats admin-stats--compact">
        <Stat label={`Total sales · ${span.span.toLowerCase()}`} value={peso(total)} note={`${totalCount} completed & paid ${totalCount === 1 ? 'order' : 'orders'}`} />
        <Stat label="Farmers with sales" value={rows.filter((r) => r.salesCount).length} note={`of ${rows.length} farmers`} />
        <Stat label="Products sold" value={unitsText(rows.reduce((acc, r) => { for (const [u, q] of Object.entries(r.units)) acc[u] = (acc[u] || 0) + q; return acc }, {}))} note="Completed & paid orders" small />
        <Stat label="Pending payments (now)" value={peso(rows.reduce((s, r) => s + r.pendingAmount, 0))} note={`${rows.reduce((s, r) => s + r.pendingCount, 0)} unpaid orders, not counted`} />
      </div>

      <Panel title="Sales over time (all farmers)" icon={ChartIcon}
        action={(
          <div className="fs-seg" role="tablist" aria-label="Group sales by">
            {PERIODS.map((p) => <button key={p.key} type="button" role="tab" aria-selected={period === p.key} className={period === p.key ? 'is-on' : ''} onClick={() => setPeriod(p.key)}>{p.label}</button>)}
          </div>
        )}>
        <p className="admin-muted afs-span">{span.span} · by completion date (Philippine time)</p>
        <BarChart points={overall} />
      </Panel>

      {pick && <FarmerDetail row={pick} period={period} span={span} onClose={() => choose(null)} />}

      <Panel title="Compare farmers" icon={TractorIcon}>
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search a farmer or farm..." aria-label="Search farmers" />
          </label>
        </div>
        {shown.length === 0 ? <p className="admin-empty">No farmer matches.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table afs-table">
              <thead><tr><th>Farmer</th><th>Sales · {span.span.toLowerCase()}</th><th>Orders</th><th>Products sold</th><th>Pending payments</th><th></th></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.farmer.user_id} className={selected === r.farmer.user_id ? 'is-picked' : ''}>
                    <td><span className="admin-who"><FarmerAvatar farmer={r.farmer} className="admin-avatar" /><span><strong>{r.farmer.full_name}</strong><span>{r.farmer.farm_name || '—'}</span></span></span></td>
                    <td>
                      <strong>{peso(r.sales)}</strong>
                      <span className="afs-bar" aria-hidden="true"><span style={{ width: `${best ? Math.max(2, (r.sales / best) * 100) : 0}%` }} /></span>
                    </td>
                    <td>{r.salesCount}</td>
                    <td>{unitsText(r.units)}</td>
                    <td>{r.pendingCount ? `${peso(r.pendingAmount)} · ${r.pendingCount}` : '—'}</td>
                    <td><button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={() => { choose(r.farmer.user_id); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>View sales</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="admin-note">A sale counts only when the order is completed and its payment was verified (marked paid). Cancelled and unpaid orders are never counted.</p>
      </Panel>
    </div>
  )
}

function FarmerDetail({ row, period, span, onClose }) {
  const series = salesByPeriod(row.orders, period)
  const history = salesInPeriod(row.orders, period).sort((a, b) => new Date(saleDate(b)) - new Date(saleDate(a)))
  return (
    <section className="admin-panel afs-detail" aria-labelledby="afs-detail-title">
      <div className="av-review__head">
        <span className="admin-who"><FarmerAvatar farmer={row.farmer} className="admin-avatar" /><span><strong id="afs-detail-title">{row.farmer.full_name}</strong><span>{row.farmer.farm_name || '—'}</span></span></span>
        <button type="button" className="admin-link" onClick={onClose}>Close ×</button>
      </div>
      <div className="afs-facts">
        <span><b>{peso(row.sales)}</b> sales · {span.span.toLowerCase()}</span>
        <span><b>{row.salesCount}</b> completed & paid orders</span>
        <span><b>{unitsText(row.units)}</b> sold</span>
        <span><b>{peso(row.allTime)}</b> all-time sales</span>
        <span><b>{peso(row.pendingAmount)}</b> pending payments now</span>
      </div>
      <BarChart points={series} />
      <h3 className="afs-sub">Transactions · {span.span.toLowerCase()}</h3>
      {history.length === 0 ? <p className="admin-empty">No completed and paid orders in this period.</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Completed</th><th>Order</th><th>Products</th><th>Payment</th><th>Amount</th></tr></thead>
            <tbody>
              {history.map((o) => (
                <tr key={o.order_id}>
                  <td>{formatDateTime(saleDate(o))}</td>
                  <td><Link to={`/admin/orders?open=${o.order_id}`} className="admin-link">{orderNumber(o.order_id)}</Link></td>
                  <td>{o.order_items.map((i) => `${i.products?.product_name ?? 'Product'} × ${i.quantity} ${i.products?.unit ?? ''}`).join(', ')}</td>
                  <td>{o.payment_method === 'GCash' ? `GCash ${o.gcash_reference || ''}` : 'Cash'}</td>
                  <td>{peso(o.total_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Stat({ label, value, note, small }) {
  return (
    <div className="admin-stat admin-stat--green">
      <div>
        <p className="admin-stat__label">{label}</p>
        <p className={small ? 'admin-stat__value afs-small' : 'admin-stat__value'}>{value}</p>
        <p className="admin-trend">{note}</p>
      </div>
    </div>
  )
}
