import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchMyOrders, fetchPeople, cancelOrder, orderNumber, formatDateTime, DELIVERY_LABEL, paymentLabel, ORDER_FILTERS, tabLabel } from '../lib/orders'
import { peso } from '../lib/pricing'
import { fetchMyReviews } from '../lib/reviews'
import ConfirmDialog from '../components/ConfirmDialog'
import { StatusBadge, PaymentBadge, GcashBox, RepurchaseButton } from '../components/OrderBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'

// My Orders (buyers): every order with its real status, grouped in tabs.
// Each card: number, date, product photos, item count, total, delivery, payment status, status.
// Actions stay few: View Details (all), Repurchase (completed), Cancel (pending, as before),
// and the GCash reference box when a GCash order still needs it.
export default function MyOrders() {
  const { profile } = useAuth()
  const [searchParams] = useSearchParams()
  const [orders, setOrders] = useState([])
  const [farmers, setFarmers] = useState({})
  const [state, setState] = useState('loading')
  const [filter, setFilter] = useState('All')
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [cancelling, setCancelling] = useState(null) // order waiting for "Cancel this order?"
  const [reviewed, setReviewed] = useState(null) // order_item_ids the buyer already rated (null = unknown)

  const load = useCallback(async () => {
    try {
      const rows = await fetchMyOrders('buyer', profile.user_id)
      setFarmers(await fetchPeople([...new Set(rows.map((o) => o.farmer_id))]))
      setOrders(rows)
      setState('ready')
      fetchMyReviews(profile.user_id).then((r) => setReviewed(new Set(r.map((x) => x.order_item_id)))).catch(() => setReviewed(null))
    } catch {
      setState('error')
    }
  }, [profile.user_id])

  useEffect(() => {
    load()
  }, [load])

  async function cancel() {
    const order = cancelling
    setBusyId(order.order_id)
    setNotice(null)
    try {
      await cancelOrder(order.order_id)
      setNotice({ type: 'ok', text: `Order ${orderNumber(order.order_id)} was cancelled.` })
      await load()
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
    setBusyId(null)
    setCancelling(null)
  }

  // Older links (/orders?order=12, from notifications) open the order's details page
  const legacyId = Number(searchParams.get('order'))
  if (legacyId) return <Navigate to={`/orders/view?id=${legacyId}`} replace />

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading your orders…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">Your orders could not be loaded. Please refresh the page.</p></div>

  const shown = filter === 'All' ? orders : orders.filter((o) => o.order_status === filter)

  return (
    <div className="cf-page">
      <div className="cf-shell oh">
        <header className="cf-page__head oh__head">
          <div>
            <h1>My Orders</h1>
            <p>{orders.length === 0 ? 'Your orders will appear here.' : `${orders.length} ${orders.length === 1 ? 'order' : 'orders'} · each farm’s part of a purchase is its own order.`}</p>
          </div>
          <Link to="/products" className="cf-btn cf-btn--ghost oh__shop">Shop products</Link>
        </header>

        {orders.length === 0 ? (
          <div className="cf-card oh-empty">
            <p className="dash-empty">You have no orders yet.</p>
            <Link to="/products" className="cf-btn cf-btn--primary">Browse Products</Link>
          </div>
        ) : (
          <>
            <div className="order-tabs oh-tabs" role="tablist" aria-label="Filter orders">
              {ORDER_FILTERS.map((name) => {
                const count = name === 'All' ? orders.length : orders.filter((o) => o.order_status === name).length
                return (
                  <button key={name} type="button" role="tab" aria-selected={filter === name}
                    className={filter === name ? 'order-tab oh-tab is-on' : 'order-tab oh-tab'} onClick={() => setFilter(name)}>
                    {tabLabel(name)} <span className="oh-tab__count">({count})</span>
                  </button>
                )
              })}
            </div>

            {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
            {shown.length === 0 && <p className="dash-empty oh-none">No {filter.toLowerCase()} orders.</p>}

            <div className="oh-list">
              {shown.map((order) => {
                const farmer = farmers[order.farmer_id]
                const farmName = farmer?.farm_name || farmer?.full_name || 'Farm'
                const items = order.order_items
                const itemCount = items.reduce((sum, i) => sum + i.quantity, 0)
                return (
                  <article key={order.order_id} className="order-card oh-card" id={`order-${order.order_id}`}>
                    <div className="oh-card__top">
                      <div>
                        <h2>Order {orderNumber(order.order_id)}</h2>
                        <p className="oh-card__meta">{formatDateTime(order.order_date)} · {farmName}</p>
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
                        <p className="oh-card__names">{items.map((i) => i.products?.product_name ?? 'Product').join(', ')}</p>
                        <p className="oh-card__facts">
                          <span>{itemCount} {itemCount === 1 ? 'unit' : 'units'} · {items.length} {items.length === 1 ? 'product' : 'products'}</span>
                          <span>{DELIVERY_LABEL[order.delivery_option] ?? order.delivery_option}</span>
                          <span>{paymentLabel(order)} · <PaymentBadge status={order.payment_status} order={order} /></span>
                        </p>
                      </div>
                      <p className="oh-card__total"><span>Total</span><strong>{peso(order.total_amount)}</strong></p>
                    </div>

                    <GcashBox order={order} farmer={farmer} onChanged={load} compact />
                    {order.order_status === 'Completed' && reviewed && order.order_items.some((i) => !reviewed.has(i.order_item_id)) && (
                      <p className="cf-hint oh-card__hint oh-card__hint--rate">
                        How was your order? <Link to={`/orders/view?id=${order.order_id}&focus=reviews`}>Rate your products ›</Link>
                      </p>
                    )}
                    {order.order_status === 'HandedOver' && (
                      <p className="cf-hint oh-card__hint oh-card__hint--ready">
                        {order.delivery_option === 'Pickup' ? 'Picked up' : 'Delivered'}. <Link to={`/orders/view?id=${order.order_id}`}>Confirm you received it ›</Link>
                      </p>
                    )}
                    {order.order_status === 'Ready' && (
                      <p className="cf-hint oh-card__hint oh-card__hint--ready">
                        Ready for pick-up at {farmName}. Contact the farm{farmer?.contact_number ? ` at ${farmer.contact_number}` : ''} to arrange the time.
                      </p>
                    )}
                    {order.order_status === 'Confirmed' && (
                      <p className="cf-hint oh-card__hint">
                        The farmer confirmed your order. To change it now, contact {farmName}{farmer?.contact_number ? ` at ${farmer.contact_number}` : ''}.
                      </p>
                    )}

                    <div className="oh-card__actions">
                      <Link to={`/orders/view?id=${order.order_id}`} className="cf-btn cf-btn--ghost oh-card__view">View Details</Link>
                      {order.order_status === 'Pending' && (
                        <button type="button" className="cf-link oh-card__cancel" disabled={busyId === order.order_id} onClick={() => setCancelling(order)}>
                          Cancel order
                        </button>
                      )}
                      <RepurchaseButton order={order} compact />
                    </div>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelling)}
        busy={Boolean(busyId)}
        title="Cancel this order?"
        text={cancelling ? `Order ${orderNumber(cancelling.order_id)} will be cancelled and the farmer will no longer prepare it. You can cancel only while it is Pending.` : ''}
        confirmLabel="Yes, cancel order"
        busyLabel="Cancelling…"
        cancelLabel="Keep order"
        onConfirm={cancel}
        onCancel={() => !busyId && setCancelling(null)}
      />
    </div>
  )
}
