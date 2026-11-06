import { useState } from 'react'
import { Link } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, RangePicker, LineChart, Donut, pct } from '../components/admin/AdminUi'
import { CartIcon, PesoIcon, TractorIcon, BoxIcon, ChartIcon, ClockIcon, LeafIcon, UsersIcon, CardIcon } from '../components/admin/AdminIcons'
import { inRange, rangeDates, rangeLabel, salesSeries, shortDate } from '../lib/adminReports'
import { orderNumber, formatDateTime } from '../lib/orders'
import { peso } from '../lib/pricing'

// Admin Dashboard (v23). Every number is counted from the database records.
// Sales = Completed orders only. The chart and the status ring follow the chosen period.

const CheckIcon = (p) => (
  <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" />
  </svg>
)
export const STATUS_COLOURS = { Completed: '#4a9a3f', Confirmed: '#f2c94c', Ready: '#3fa98a', OutForDelivery: '#56b3c9', HandedOver: '#7cc576', Pending: '#f2994a', Cancelled: '#d64545' }

export default function AdminDashboard() {
  const { data } = useAdminData()
  const [range, setRange] = useState('7days')
  const dates = rangeDates(range)
  const { orders, products, profiles, people, audit } = data

  // ---- summary (all time, counted from the records) ----
  const consumers = profiles.filter((p) => p.user_role === 'buyer' && p.account_status !== 'deleted')
  const farmers = profiles.filter((p) => p.user_role === 'farmer' && p.account_status === 'active')
  const waitingFarmers = profiles.filter((p) => p.user_role === 'farmer' && p.account_status === 'pending').length
  const activeProducts = products.filter((p) => p.is_active)
  const pending = orders.filter((o) => o.order_status === 'Pending')
  const completed = orders.filter((o) => o.order_status === 'Completed')
  // Sales = completed AND paid (same rule as Reports and the farmers' Sales & Earnings)
  const sales = completed.filter((o) => o.payment_status === 'Paid').reduce((s, o) => s + Number(o.total_amount), 0)
  const completedUnpaid = completed.filter((o) => o.payment_status !== 'Paid')
  const cards = [
    { key: 'consumers', icon: UsersIcon, label: 'Registered consumers', value: consumers.length, note: `${consumers.filter((p) => p.account_status === 'suspended').length} deactivated`, to: '/admin/users' },
    { key: 'farmers', icon: TractorIcon, label: 'Approved farmers', value: farmers.length, note: waitingFarmers ? `${waitingFarmers} waiting for approval` : 'None waiting', to: waitingFarmers ? '/admin/farmers?status=pending' : '/admin/farmers', tone: waitingFarmers ? 'warn' : '' },
    { key: 'products', icon: BoxIcon, label: 'Total products', value: products.length, note: `${products.length - activeProducts.length} hidden`, to: '/admin/products' },
    { key: 'listings', icon: LeafIcon, label: 'Active listings', value: activeProducts.length, note: `${activeProducts.filter((p) => p.stock === 0).length} sold out`, to: '/admin/inventory' },
    { key: 'orders', icon: CartIcon, label: 'Total orders', value: orders.length, note: `${orders.filter((o) => o.order_status === 'Cancelled').length} cancelled`, to: '/admin/orders' },
    { key: 'pending', icon: ClockIcon, label: 'Pending orders', value: pending.length, note: 'Waiting for the farmer', to: '/admin/orders?status=Pending', tone: pending.length ? 'warn' : '' },
    { key: 'completed', icon: CheckIcon, label: 'Completed orders', value: completed.length, note: 'Picked up or delivered', to: '/admin/orders?status=Completed' },
    { key: 'sales', icon: PesoIcon, label: 'Sales (completed & paid)', value: peso(sales), note: completedUnpaid.length ? `${completedUnpaid.length} completed ${completedUnpaid.length === 1 ? 'order is' : 'orders are'} still unpaid` : 'Gross, before farmers\' costs', to: '/admin/farmer-sales', tone: 'green' },
  ]

  // ---- chart + status for the chosen period ----
  const now = orders.filter((o) => inRange(o.order_date, dates.from, dates.to))
  const statuses = ['Completed', 'HandedOver', 'OutForDelivery', 'Ready', 'Confirmed', 'Pending', 'Cancelled'].map((status) => ({
    label: status, value: now.filter((o) => o.order_status === status).length, colour: STATUS_COLOURS[status],
  }))

  const recent = orders.slice(0, 6)
  const activity = adminActivity({ orders, products, profiles, audit, people }).slice(0, 9)

  return (
    <div className="admin-page">
      <PageHead title="Dashboard" subtitle="An overview of eFarm, counted from the records in the database." />

      <ul className="adm-stats">
        {cards.map((c) => (
          <li key={c.key}>
            <Link to={c.to} className={`adm-stat${c.tone ? ` adm-stat--${c.tone}` : ''}`} data-stat={c.key}>
              <span className="adm-stat__icon"><c.icon size={16} /></span>
              <span className="adm-stat__label">{c.label}</span>
              <strong className="adm-stat__value">{typeof c.value === 'number' ? c.value.toLocaleString('en-PH') : c.value}</strong>
              <span className="adm-stat__note">{c.note}</span>
            </Link>
          </li>
        ))}
      </ul>

      <nav className="adm-quick" aria-label="Quick actions">
        <Link to="/admin/farmers"><TractorIcon size={15} /> Manage Farmers</Link>
        <Link to="/admin/users"><UsersIcon size={15} /> Manage Consumers</Link>
        <Link to="/admin/products"><LeafIcon size={15} /> Manage Products</Link>
        <Link to="/admin/orders"><CartIcon size={15} /> Manage Orders</Link>
        <Link to="/admin/payments"><CardIcon size={15} /> View Payments</Link>
      </nav>

      <div className="admin-grid admin-grid--wide-left">
        <Panel title="Recent Orders" icon={ClockIcon} action={<Link to="/admin/orders" className="admin-btn admin-btn--outline admin-btn--small">View all orders</Link>}>
          {recent.length === 0 ? <p className="admin-empty">No orders yet.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table admin-table--compact">
                <thead><tr><th>Order</th><th>Consumer</th><th>Farm</th><th>Amount</th><th>Payment</th><th>Status</th></tr></thead>
                <tbody>
                  {recent.map((o) => {
                    const farm = people[o.farmer_id]
                    return (
                      <tr key={o.order_id}>
                        <td><Link to={`/admin/orders?open=${o.order_id}`} className="admin-link adm-order-link" aria-label={`View ${orderNumber(o.order_id)}`}>{orderNumber(o.order_id)}</Link><span className="admin-cell-sub admin-muted">{shortDate(o.order_date)}</span></td>
                        <td>{o.contact_name || people[o.buyer_id]?.full_name || 'Consumer'}</td>
                        <td>{farm?.farm_name || farm?.full_name || 'Farm'}</td>
                        <td>{peso(o.total_amount)}</td>
                        <td><Pill value={o.payment_status} /></td>
                        <td><Pill value={o.order_status} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Recent Activity" icon={ChartIcon}>
          {activity.length === 0 ? <p className="admin-empty">No activity yet.</p> : (
            <ul className="adm-activity">
              {activity.map((a) => (
                <li key={a.key} className={`adm-activity__item adm-activity__item--${a.kind}`}>
                  <span className="adm-activity__dot" aria-hidden="true" />
                  <div>
                    {a.to ? <Link to={a.to}>{a.text}</Link> : <span>{a.text}</span>}
                    <time dateTime={a.at}>{formatDateTime(a.at)}</time>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="admin-grid admin-grid--wide-left">
        <Panel title="Sales Overview" icon={ChartIcon} subtitle="Completed orders, by order date"
          action={<RangePicker value={range} onChange={setRange} label={rangeLabel(dates)} />}>
          <LineChart points={salesSeries(orders, dates.from, dates.to)} title="Sales overview" />
        </Panel>

        <Panel title="Orders Status" icon={CartIcon} subtitle={rangeLabel(dates)}>
          <div className="admin-status">
            <Donut parts={statuses} centre={now.length.toLocaleString('en-PH')} caption="Orders" />
            <ul className="admin-legend">
              {statuses.map((s) => (
                <li key={s.label}>
                  <span className="admin-legend__dot" style={{ background: s.colour }} />
                  <span className="admin-legend__name">{s.label}</span>
                  <strong>{s.value}</strong>
                  <span className="admin-legend__pct">{pct(s.value, now.length)}%</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      </div>
    </div>
  )
}

// Recent activity: only events with a recorded time — sign-ups, orders (placed, confirmed, paid,
// completed, cancelled), products added, and admin account actions. Nothing is estimated.
export function adminActivity({ orders, products, profiles, audit = [], people }) {
  const events = []
  for (const p of profiles) {
    if (p.account_status === 'deleted' || p.user_role === 'admin') continue
    events.push({ key: `u${p.user_id}`, kind: 'user', at: p.created_at, text: `New ${p.user_role === 'farmer' ? 'farmer' : 'consumer'} registered: ${p.full_name}`, to: `/admin/accounts/view?id=${p.user_id}&role=${p.user_role}` })
  }
  for (const o of orders) {
    const no = orderNumber(o.order_id)
    const to = `/admin/orders?open=${o.order_id}`
    const farm = people[o.farmer_id]?.farm_name || people[o.farmer_id]?.full_name || 'the farm'
    events.push({ key: `o${o.order_id}`, kind: 'order', at: o.order_date, text: `New order ${no} placed with ${farm}`, to })
    if (o.confirmed_at) events.push({ key: `c${o.order_id}`, kind: 'confirmed', at: o.confirmed_at, text: `Order ${no} confirmed`, to })
    if (o.paid_at && o.payment_status === 'Paid') events.push({ key: `p${o.order_id}`, kind: 'paid', at: o.paid_at, text: `Payment for ${no} marked as paid`, to })
    if (o.completed_at) events.push({ key: `d${o.order_id}`, kind: 'completed', at: o.completed_at, text: `Order ${no} completed`, to })
    if (o.cancelled_at) events.push({ key: `x${o.order_id}`, kind: 'cancelled', at: o.cancelled_at, text: `Order ${no} cancelled`, to })
  }
  for (const p of products) {
    if (p.created_at) events.push({ key: `a${p.product_id}`, kind: 'product', at: p.created_at, text: `Product added: ${p.product_name}` })
  }
  for (const a of audit) {
    const what = { deactivated: 'deactivated', reactivated: 'reactivated', deleted: 'deleted', anonymized: 'deleted (records kept)' }[a.action]
    events.push({ key: `l${a.log_id}`, kind: 'account', at: a.created_at, text: `${a.target_role === 'farmer' ? 'Farmer' : 'Consumer'} account ${what}${a.action === 'deactivated' || a.action === 'reactivated' ? `: ${a.target_name}` : ''}`,
      to: people[a.target_id] ? `/admin/accounts/view?id=${a.target_id}&role=${a.target_role}` : null })
  }
  return events.sort((a, b) => new Date(b.at) - new Date(a.at))
}

export function itemsText(order) {
  const n = order.order_items.length
  return `${n} ${n === 1 ? 'item' : 'items'}`
}
