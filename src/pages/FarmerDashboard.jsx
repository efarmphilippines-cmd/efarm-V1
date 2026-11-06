import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchMyOrders, fetchPeople, orderNumber, formatDateTime } from '../lib/orders'
import { fetchMyProducts } from '../lib/products'
import { fetchNotifications } from '../lib/notifications'
import { farmerStats, recentActivity } from '../lib/farmer'
import { peso } from '../lib/pricing'
import { StatusBadge, PaymentBadge } from '../components/OrderBits'
import FarmerNav, { Icon } from '../components/FarmerNav'
import { STATUS_LABEL } from './Account'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import '../components/FarmerPages.css'

// Farmer Dashboard: shop summary, recent orders, recent activity and quick actions.
// Every number comes from the farmer's own products and orders in the database (RLS returns only theirs).
export default function FarmerDashboard() {
  const { profile } = useAuth()
  const status = profile.account_status
  const active = status === 'active'
  const [data, setData] = useState({ state: 'loading', orders: [], products: [], notes: [], buyers: {} })

  const load = useCallback(async () => {
    try {
      const [orders, products, notes] = await Promise.all([
        fetchMyOrders('farmer', profile.user_id),
        fetchMyProducts(profile.user_id),
        fetchNotifications(50).catch(() => []),
      ])
      orders.sort((a, b) => new Date(b.order_date) - new Date(a.order_date) || b.order_id - a.order_id)
      const buyers = await fetchPeople([...new Set(orders.slice(0, 5).map((o) => o.buyer_id))]).catch(() => ({}))
      setData({ state: 'ready', orders, products, notes, buyers })
    } catch {
      setData((d) => ({ ...d, state: 'error' }))
    }
  }, [profile.user_id])

  useEffect(() => {
    load()
  }, [load])

  const stats = farmerStats(data.orders, data.products)
  const recent = data.orders.slice(0, 5)
  const activity = recentActivity(data.orders, data.products, data.notes, 6)
  const firstName = profile.full_name.split(' ')[0]

  const cards = [
    { key: 'products', label: 'Total products', value: stats.totalProducts, note: stats.totalProducts ? `${stats.activeProducts} shown to buyers` : 'None listed yet', to: '/farmer/products', icon: 'box' },
    { key: 'active', label: 'Active products', value: stats.activeProducts, note: stats.soldOut ? `${stats.soldOut} sold out` : 'Visible on eFarm', to: '/farmer/products', icon: 'eye' },
    { key: 'pending', label: 'Pending orders', value: stats.pending, note: stats.pending ? 'Waiting for your review' : 'Nothing to review', to: '/farmer/orders?status=Pending', icon: 'clock', tone: stats.pending ? 'warn' : '' },
    { key: 'confirmed', label: 'Confirmed orders', value: stats.confirmed, note: 'To prepare and hand over', to: '/farmer/orders?status=Confirmed', icon: 'check' },
    { key: 'completed', label: 'Completed orders', value: stats.completed, note: stats.cancelled ? `${stats.cancelled} cancelled` : 'Picked up or delivered', to: '/farmer/orders?status=Completed', icon: 'done' },
    { key: 'sales', label: 'Total sales (paid)', value: peso(stats.salesPaid), note: stats.completed ? `From ${stats.completed} completed ${stats.completed === 1 ? 'order' : 'orders'} · see Sales & Earnings` : 'Completed & paid orders', to: '/farmer/sales', icon: 'peso', tone: 'green' },
  ]

  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell">
        <FarmerNav />
        <header className="fm-head">
          <div>
            <p className="fm-head__kicker">{profile.farm_name || 'Farmer Dashboard'}</p>
            <h1>Good day, {firstName}</h1>
            <p className="fm-head__lead">Here is what is happening with your shop on eFarm.</p>
          </div>
          {active && (
            <Link to="/farmer/products?new=1" className="cf-btn cf-btn--primary fm-head__cta"><Icon name="plus" /> Add Product</Link>
          )}
        </header>

        {(status === 'pending' || status === 'rejected') && (
          <div className={status === 'rejected' ? 'cf-note cf-note--error fm-banner' : 'cf-note fm-banner'} role="status">
            {status === 'rejected'
              ? <><strong>Your farmer application was not approved.</strong> {profile.verification_note ? `Reason: ${profile.verification_note}. ` : ''}<Link to="/farmer/verify">Send a new valid ID</Link>.</>
              : profile.id_submitted_at
                ? <><strong>Your application is being reviewed (Pending Verification).</strong> An eFarm admin is checking your valid ID. Once approved, you can list your palay, monggo, mani and mais here. You can already complete <Link to="/farmer/profile">your profile</Link>.</>
                : <><strong>One step left: upload a valid ID.</strong> eFarm checks every farmer before they can sell. <Link to="/farmer/verify">Upload your valid ID</Link>.</>}
          </div>
        )}
        {status === 'suspended' && (
          <div className="cf-note cf-note--error fm-banner" role="status">
            <strong>{STATUS_LABEL[status]}.</strong> Please contact eFarm through the <Link to="/contact">Contact page</Link> for help.
          </div>
        )}

        {data.state === 'error' && <p className="cf-note cf-note--error">Your shop summary could not be loaded. Please refresh the page.</p>}

        <section aria-labelledby="fm-overview">
          <h2 id="fm-overview" className="sr-only">Shop overview</h2>
          <ul className="fm-stats">
            {cards.map((card) => (
              <li key={card.key}>
                <Link to={card.to} className={`fm-stat${card.tone ? ` fm-stat--${card.tone}` : ''}`} data-stat={card.key}>
                  <span className="fm-stat__icon"><Icon name={card.icon} size={16} /></span>
                  <span className="fm-stat__label">{card.label}</span>
                  <strong className="fm-stat__value">{data.state === 'loading' ? '…' : card.value}</strong>
                  <span className="fm-stat__note">{data.state === 'loading' ? ' ' : card.note}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="fm-grid">
          <section className="cf-card fm-panel" aria-labelledby="fm-recent">
            <div className="fm-panel__head">
              <h2 id="fm-recent">Recent orders</h2>
              <Link to="/farmer/orders" className="cf-link">View all orders</Link>
            </div>
            {data.state === 'loading' ? (
              <p className="fm-empty">Loading…</p>
            ) : recent.length === 0 ? (
              <p className="fm-empty">No orders yet. Orders appear here when buyers order your products.</p>
            ) : (
              <ul className="fm-orders">
                {recent.map((order) => {
                  const units = order.order_items.reduce((s, i) => s + i.quantity, 0)
                  const buyer = order.contact_name || data.buyers[order.buyer_id]?.full_name || 'Buyer'
                  return (
                    <li key={order.order_id} className="fm-order">
                      <Link to={`/farmer/orders/view?id=${order.order_id}`} className="fm-order__link">
                        <span className="fm-order__main">
                          <strong>{orderNumber(order.order_id)}</strong>
                          <span>{formatDateTime(order.order_date)} · {buyer}</span>
                        </span>
                        <span className="fm-order__items">{order.order_items.length} {order.order_items.length === 1 ? 'product' : 'products'} · {units} {units === 1 ? 'unit' : 'units'}</span>
                        <span className="fm-order__badges">
                          <PaymentBadge status={order.payment_status} order={order} />
                          <StatusBadge status={order.order_status} />
                        </span>
                        <strong className="fm-order__total">{peso(order.total_amount)}</strong>
                        <span className="fm-order__go" aria-hidden="true">›</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <div className="fm-side">
            <section className="cf-card fm-panel" aria-labelledby="fm-quick">
              <div className="fm-panel__head"><h2 id="fm-quick">Quick actions</h2></div>
              <div className="fm-quick">
                {active ? (
                  <>
                    <Link to="/farmer/products?new=1" className="fm-quick__btn"><Icon name="plus" /> Add Product</Link>
                    <Link to="/farmer/products" className="fm-quick__btn"><Icon name="box" /> Manage Products</Link>
                    <Link to="/farmer/orders" className="fm-quick__btn"><Icon name="list" /> View Orders</Link>
                  </>
                ) : (
                  <p className="fm-empty">Products and orders open after your account is approved.</p>
                )}
                <Link to="/farmer/profile" className="fm-quick__btn"><Icon name="user" /> Edit Profile</Link>
              </div>
            </section>

            <section className="cf-card fm-panel" aria-labelledby="fm-activity">
              <div className="fm-panel__head"><h2 id="fm-activity">Recent activity</h2></div>
              {data.state === 'loading' ? (
                <p className="fm-empty">Loading…</p>
              ) : activity.length === 0 ? (
                <p className="fm-empty">No activity yet.</p>
              ) : (
                <ul className="fm-activity">
                  {activity.map((event) => (
                    <li key={event.key} className={`fm-activity__item fm-activity__item--${event.kind}`}>
                      <span className="fm-activity__dot" aria-hidden="true" />
                      <div>
                        {event.orderId ? <Link to={`/farmer/orders/view?id=${event.orderId}`}>{event.text}</Link> : <span>{event.text}</span>}
                        <time dateTime={event.at}>{formatDateTime(event.at)}</time>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
