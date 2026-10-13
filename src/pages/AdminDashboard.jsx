import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Initials, RangePicker, MoreMenu, Trend, StatCard, LineChart, Donut, pct } from '../components/admin/AdminUi'
import { CartIcon, PesoIcon, TractorIcon, BoxIcon, ChartIcon, ClockIcon, LeafIcon, UserIcon } from '../components/admin/AdminIcons'
import FarmerAvatar from '../components/FarmerAvatar'
import { inRange, rangeDates, rangeLabel, change, salesSeries, shortDate, CATEGORY_IMAGES, CATEGORY_LABELS } from '../lib/adminReports'
import { orderNumber } from '../lib/orders'
import { peso } from '../lib/pricing'

// Admin Dashboard (Figma: efarm-dashboard 1). Every number is counted from the database.
// Sales = Completed orders only. "vs previous period" compares with the same number of days just before.
export const STATUS_COLOURS = { Completed: '#4a9a3f', Confirmed: '#f2c94c', Pending: '#f2994a', Cancelled: '#d64545' }

export default function AdminDashboard() {
  const { data } = useAdminData()
  const navigate = useNavigate()
  const [range, setRange] = useState('7days')
  const dates = rangeDates(range)
  const { orders, products, categories, profiles, people } = data

  const now = orders.filter((o) => inRange(o.order_date, dates.from, dates.to))
  const before = orders.filter((o) => inRange(o.order_date, dates.prevFrom, dates.prevTo))
  const sales = (list) => list.filter((o) => o.order_status === 'Completed').reduce((s, o) => s + Number(o.total_amount), 0)
  const farmers = profiles.filter((p) => p.user_role === 'farmer' && p.account_status === 'active')
  const newFarmers = farmers.filter((p) => inRange(p.created_at, dates.from, dates.to)).length
  const activeProducts = products.filter((p) => p.is_active)
  const newProducts = activeProducts.filter((p) => p.created_at && inRange(p.created_at, dates.from, dates.to)).length

  const statuses = ['Completed', 'Confirmed', 'Pending', 'Cancelled'].map((status) => ({
    label: status, value: now.filter((o) => o.order_status === status).length, colour: STATUS_COLOURS[status],
  }))

  // Top selling crops: completed orders in the period, by crop category
  const productById = Object.fromEntries(products.map((p) => [p.product_id, p]))
  const completedNow = now.filter((o) => o.order_status === 'Completed')
  const totalSales = sales(now)
  const top = categories.map((c) => {
    const withCrop = completedNow.filter((o) => o.order_items.some((i) => productById[i.product_id]?.category_id === c.category_id))
    const amount = completedNow.reduce((s, o) => s + o.order_items
      .filter((i) => productById[i.product_id]?.category_id === c.category_id)
      .reduce((t, i) => t + Number(i.subtotal), 0), 0)
    return { ...c, orders: withCrop.length, amount, share: pct(amount, totalSales) }
  }).sort((a, b) => b.amount - a.amount || b.orders - a.orders)

  const recent = orders.slice(0, 6)
  const newUsers = profiles.filter((p) => p.user_role === 'buyer').slice(0, 4)
  const recentFarmers = farmers.slice(0, 4)

  return (
    <div className="admin-page">
      <PageHead title="Dashboard" subtitle="Welcome back! Here’s what’s happening with eFarm today.">
        <RangePicker value={range} onChange={setRange} label={rangeLabel(dates)} />
      </PageHead>

      <div className="admin-stats">
        <StatCard tone="green" icon={CartIcon} label="Total Orders" value={now.length.toLocaleString('en-PH')}>
          <Trend value={change(now.length, before.length)} />
        </StatCard>
        <StatCard tone="yellow" icon={PesoIcon} label="Total Sales" value={peso(totalSales)}>
          <Trend value={change(totalSales, sales(before))} />
        </StatCard>
        <StatCard tone="mint" icon={TractorIcon} label="Registered Farmers" value={farmers.length.toLocaleString('en-PH')}>
          <p className="admin-trend admin-trend--up"><strong>+{newFarmers}</strong> new in this period</p>
        </StatCard>
        <StatCard tone="peach" icon={BoxIcon} label="Active Products" value={activeProducts.length.toLocaleString('en-PH')}>
          <p className="admin-trend admin-trend--up"><strong>+{newProducts}</strong> listed in this period</p>
        </StatCard>
      </div>

      <div className="admin-grid admin-grid--wide-left">
        <Panel title="Sales Overview" icon={ChartIcon} subtitle="Completed orders, by order date"
          action={<span className="admin-chip">{rangeLabel(dates)}</span>}>
          <LineChart points={salesSeries(orders, dates.from, dates.to)} title="Sales overview" />
        </Panel>

        <Panel title="Orders Status" icon={CartIcon}>
          <div className="admin-status">
            <Donut parts={statuses} centre={now.length.toLocaleString('en-PH')} caption="Total Orders" />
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

      <div className="admin-grid admin-grid--wide-left">
        <Panel title="Recent Orders" icon={ClockIcon} action={<Link to="/admin/orders" className="admin-btn admin-btn--outline">View All Orders</Link>}>
          {recent.length === 0 ? <p className="admin-empty">No orders yet.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table admin-table--compact">
                <thead><tr><th>#</th><th>Order ID</th><th>Users</th><th>Items</th><th>Total Amount</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
                <tbody>
                  {recent.map((o, i) => (
                    <tr key={o.order_id}>
                      <td>{i + 1}</td>
                      <td>{orderNumber(o.order_id)}</td>
                      <td>{people[o.buyer_id]?.full_name ?? 'Buyer'}</td>
                      <td>{itemsText(o)}</td>
                      <td>{peso(o.total_amount)}</td>
                      <td><Pill value={o.order_status} /></td>
                      <td>{shortDate(o.order_date)}</td>
                      <td>
                        <MoreMenu label={`Actions for ${orderNumber(o.order_id)}`} items={[
                          { label: 'View order', onClick: () => navigate(`/admin/orders?open=${o.order_id}`) },
                        ]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Top Selling Products" icon={LeafIcon} action={<Link to="/admin/reports?tab=products" className="admin-btn admin-btn--outline">View All →</Link>}>
          <ol className="admin-top-list">
            {top.map((c, i) => (
              <li key={c.category_id}>
                <span className="admin-top-list__rank">{i + 1}</span>
                <img src={CATEGORY_IMAGES[c.slug] ?? '/images/home/cat-rice.png'} alt="" />
                <div className="admin-top-list__body">
                  <p><strong>{CATEGORY_LABELS[c.slug] ?? c.category_name}</strong></p>
                  <p className="admin-muted">{c.orders} completed {c.orders === 1 ? 'order' : 'orders'}</p>
                  <span className="admin-bar"><span style={{ width: `${c.share}%` }} /></span>
                </div>
                <span className="admin-top-list__pct">{c.share}%</span>
              </li>
            ))}
          </ol>
          <p className="admin-note">Share of sales from completed orders in this period.</p>
        </Panel>
      </div>

      <div className="admin-grid admin-grid--half">
        <Panel title="New Users" icon={UserIcon} action={<Link to="/admin/users" className="admin-btn admin-btn--outline">View All →</Link>}>
          {newUsers.length === 0 ? <p className="admin-empty">No buyers have registered yet.</p> : (
            <ul className="admin-people">
              {newUsers.map((u) => (
                <li key={u.user_id}>
                  <Initials name={u.full_name} />
                  <div><strong>{u.full_name}</strong><span>Joined {shortDate(u.created_at)}</span></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recent Farmers" icon={TractorIcon} action={<Link to="/admin/farmers" className="admin-btn admin-btn--outline">View All →</Link>}>
          {recentFarmers.length === 0 ? <p className="admin-empty">No approved farmers yet.</p> : (
            <ul className="admin-people">
              {recentFarmers.map((f) => (
                <li key={f.user_id}>
                  <FarmerAvatar farmer={f} className="admin-avatar" />
                  <div><strong>{f.full_name}</strong><span>{f.farm_location || f.farm_name || 'Farmer'}</span></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  )
}

export function itemsText(order) {
  const n = order.order_items.length
  return `${n} ${n === 1 ? 'item' : 'items'}`
}
