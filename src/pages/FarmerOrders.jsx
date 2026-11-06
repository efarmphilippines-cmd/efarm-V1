import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchMyOrders, fetchPeople, orderNumber, formatDateTime, ORDER_FILTERS, paymentLabel, tabLabel } from '../lib/orders'
import { peso } from '../lib/pricing'
import { StatusBadge, PaymentBadge } from '../components/OrderBits'
import FarmerNav from '../components/FarmerNav'
import FarmerOrderActions from '../components/FarmerOrderActions'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import '../components/FarmerPages.css'

// Orders (farmers): the orders buyers placed with THIS farm (each order belongs to one farm only,
// so every item and amount shown here is the farmer's own). Same actions and database checks as before.
export default function FarmerOrders() {
  const { profile } = useAuth()
  const [searchParams] = useSearchParams()
  const wanted = searchParams.get('status')
  const [orders, setOrders] = useState([])
  const [buyers, setBuyers] = useState({})
  const [state, setState] = useState('loading')
  const [filter, setFilter] = useState(ORDER_FILTERS.includes(wanted) ? wanted : null)
  const [notice, setNotice] = useState(null)

  const load = useCallback(async () => {
    try {
      const rows = await fetchMyOrders('farmer', profile.user_id)
      setBuyers(await fetchPeople([...new Set(rows.map((o) => o.buyer_id))]))
      setOrders(rows)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [profile.user_id])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (ORDER_FILTERS.includes(wanted)) setFilter(wanted)
  }, [wanted])

  const shell = (children) => (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell">
        <FarmerNav />
        {children}
      </div>
    </div>
  )

  if (profile.account_status !== 'active') {
    return shell(
      <>
        <header className="fm-head"><div><h1>Orders</h1></div></header>
        <div className="cf-note fm-banner" role="status"><strong>Waiting for approval.</strong> You will receive orders after an eFarm admin approves your account.</div>
      </>,
    )
  }
  if (state === 'loading') return shell(<p className="page-message">Loading orders…</p>)
  if (state === 'error') return shell(<p className="page-message">Orders could not be loaded. Please refresh the page.</p>)

  // Default tab: Pending when something is waiting, otherwise all orders
  const pendingCount = orders.filter((o) => o.order_status === 'Pending').length
  const tab = filter ?? (pendingCount ? 'Pending' : 'All')
  const shown = tab === 'All' ? orders : orders.filter((o) => o.order_status === tab)

  return shell(
    <>
      <header className="fm-head">
        <div>
          <h1>Orders</h1>
          <p className="fm-head__lead">{orders.length} {orders.length === 1 ? 'order' : 'orders'} from buyers · {pendingCount} waiting for your review</p>
        </div>
        <Link to="/farmer/refunds" className="cf-btn cf-btn--ghost">Refund requests</Link>
      </header>

      <div className="order-tabs oh-tabs" role="tablist" aria-label="Filter orders">
        {ORDER_FILTERS.map((name) => {
          const count = name === 'All' ? orders.length : orders.filter((o) => o.order_status === name).length
          return (
            <button key={name} type="button" role="tab" aria-selected={tab === name}
              className={tab === name ? 'order-tab oh-tab is-on' : 'order-tab oh-tab'} onClick={() => { setFilter(name); setNotice(null) }}>
              {tabLabel(name)} <span className="oh-tab__count">({count})</span>
            </button>
          )
        })}
      </div>

      {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      {shown.length === 0 && (
        <div className="cf-card oh-empty">
          <p className="dash-empty">{orders.length === 0 ? 'No orders yet. Orders appear here when buyers order your products.' : `No ${tab.toLowerCase()} orders.`}</p>
        </div>
      )}

      <div className="oh-list">
        {shown.map((order) => {
          const buyer = buyers[order.buyer_id]
          const items = order.order_items
          return (
            <article key={order.order_id} className="order-card oh-card fo-card" id={`order-${order.order_id}`}>
              <div className="oh-card__top">
                <div>
                  <h2>Order {orderNumber(order.order_id)}</h2>
                  <p className="oh-card__meta">{formatDateTime(order.order_date)} · {order.contact_name || buyer?.full_name || 'Buyer'}</p>
                </div>
                <StatusBadge status={order.order_status} />
              </div>

              <div className="oh-card__body">
                <div className="oh-thumbs" aria-hidden="true">
                  {items.slice(0, 3).map((item) =>
                    item.products?.image_url ? <img key={item.order_item_id} src={item.products.image_url} alt="" /> : <span key={item.order_item_id} className="oh-thumbs__none" />,
                  )}
                  {items.length > 3 && <span className="oh-thumbs__more">+{items.length - 3}</span>}
                </div>
                <div className="oh-card__summary">
                  <p className="oh-card__names fo-items">
                    {items.map((i) => `${i.products?.product_name ?? 'Product'} × ${i.quantity} ${i.products?.unit ?? ''}`.trim()).join(', ')}
                  </p>
                  <p className="oh-card__facts">
                    <span>{order.delivery_option === 'Pickup' ? 'Buyer picks up' : 'You deliver (door-to-door)'}</span>
                    <span>{paymentLabel(order)} · <PaymentBadge status={order.payment_status} order={order} /></span>
                    {order.payment_method === 'GCash' && order.gcash_reference && order.payment_status === 'Unpaid' && <span className="fo-ref">GCash ref {order.gcash_reference}: check it</span>}
                  </p>
                </div>
                <p className="oh-card__total"><span>Amount</span><strong>{peso(order.total_amount)}</strong></p>
              </div>

              <div className="oh-card__actions fo-actions">
                <Link to={`/farmer/orders/view?id=${order.order_id}`} className="cf-btn cf-btn--ghost oh-card__view">View Details</Link>
                <FarmerOrderActions order={order} onResult={setNotice} onChanged={load} />
              </div>
            </article>
          )
        })}
      </div>
    </>,
  )
}
