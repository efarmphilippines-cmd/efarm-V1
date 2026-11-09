import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchMyOrders, fetchPeople, cancelOrder, confirmReceived, orderNumber, formatDateTime, DELIVERY_LABEL, paymentLabel } from '../lib/orders'
import { fetchRefunds, isOpenRefund, refundNumber } from '../lib/refunds'
import { RefundStatus } from '../components/RefundBits'
import { peso } from '../lib/pricing'
import { fetchMyReviews } from '../lib/reviews'
import ConfirmDialog from '../components/ConfirmDialog'
import { StatusBadge, PaymentBadge, GcashBox, RepurchaseButton } from '../components/OrderBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'

// My Orders (buyers): every order with its real status, grouped in tabs.
// Each card: number, date, product photos, item count, total, delivery, payment status, status.
// Actions follow the status: Cancel (pending) · Order Received (delivered / picked up) ·
// Rate Product (completed, not rated yet = "To rate") · Repurchase, plus the GCash box when needed.
// "To rate" is not a stored status: it is a completed order with a product the buyer has not rated.
const TABS = [
  { key: 'All', label: 'All Orders', test: () => true },
  { key: 'Pending', label: 'Pending', test: (o) => o.order_status === 'Pending' },
  { key: 'progress', label: 'In progress', test: (o) => ['Confirmed', 'Ready', 'OutForDelivery'].includes(o.order_status) },
  { key: 'HandedOver', label: 'Delivered / picked up', test: (o) => o.order_status === 'HandedOver' },
  { key: 'rate', label: 'To rate', test: (o, toRate) => toRate(o) },
  { key: 'Completed', label: 'Completed', test: (o) => o.order_status === 'Completed' },
  { key: 'Cancelled', label: 'Cancelled', test: (o) => o.order_status === 'Cancelled' },
]

export default function MyOrders() {
  const { profile } = useAuth()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [orders, setOrders] = useState([])
  const [farmers, setFarmers] = useState({})
  const [state, setState] = useState('loading')
  const [filter, setFilter] = useState(TABS.some((t) => t.key === searchParams.get('tab')) ? searchParams.get('tab') : 'All')
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [cancelling, setCancelling] = useState(null) // order waiting for "Cancel this order?"
  const [reviewed, setReviewed] = useState(null) // order_item_ids the buyer already rated (null = unknown)
  const [refunds, setRefunds] = useState([])
  const [receiving, setReceiving] = useState(null) // order waiting for "Have you received your order?"
  const [receiveError, setReceiveError] = useState('')

  const load = useCallback(async () => {
    try {
      const rows = await fetchMyOrders('buyer', profile.user_id)
      setFarmers(await fetchPeople([...new Set(rows.map((o) => o.farmer_id))]))
      setOrders(rows)
      setState('ready')
      fetchMyReviews(profile.user_id).then((r) => setReviewed(new Set(r.map((x) => x.order_item_id)))).catch(() => setReviewed(null))
      fetchRefunds().then(setRefunds).catch(() => setRefunds([]))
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

  // "Order Received" → confirm → go straight to Rate Products (the buyer may leave and rate later)
  async function receive() {
    const order = receiving
    setBusyId(order.order_id)
    setReceiveError('')
    try {
      await confirmReceived(order.order_id)
      navigate(`/orders/rate?id=${order.order_id}&received=1`)
    } catch (error) {
      setReceiveError(error.message)
      setBusyId(null)
    }
  }

  // Older links (/orders?order=12, from notifications) open the order's details page
  const legacyId = Number(searchParams.get('order'))
  if (legacyId) return <Navigate to={`/orders/view?id=${legacyId}`} replace />

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading your orders…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">Your orders could not be loaded. Please refresh the page.</p></div>

  const toRate = (o) => o.order_status === 'Completed' && Boolean(reviewed) && o.order_items.some((i) => !reviewed.has(i.order_item_id))
  const tab = TABS.find((t) => t.key === filter)
  const shown = orders.filter((o) => tab.test(o, toRate))
  const openRefund = (o) => refunds.find((r) => r.order_id === o.order_id && isOpenRefund(r))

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
              {TABS.map((t) => {
                const count = orders.filter((o) => t.test(o, toRate)).length
                return (
                  <button key={t.key} type="button" role="tab" aria-selected={filter === t.key}
                    className={`order-tab oh-tab${filter === t.key ? ' is-on' : ''}${t.key === 'rate' && count ? ' oh-tab--rate' : ''}`} onClick={() => setFilter(t.key)}>
                    {t.label} <span className="oh-tab__count">({count})</span>
                  </button>
                )
              })}
            </div>

            {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
            {shown.length === 0 && <p className="dash-empty oh-none">{filter === 'rate' ? 'Nothing to rate right now. Thank you!' : `No ${tab.label.toLowerCase()} orders.`}</p>}

            <div className="oh-list">
              {shown.map((order) => {
                const farmer = farmers[order.farmer_id]
                const farmName = farmer?.farm_name || farmer?.full_name || 'Farm'
                const items = order.order_items
                const itemCount = items.reduce((sum, i) => sum + i.quantity, 0)
                const rateMe = toRate(order)
                const rated = order.order_status === 'Completed' && reviewed && !rateMe
                const refund = openRefund(order)
                const unpaid = order.payment_status !== 'Paid'
                return (
                  <article key={order.order_id} className="order-card oh-card" id={`order-${order.order_id}`}>
                    <div className="oh-card__top">
                      <div>
                        <h2>Order {orderNumber(order.order_id)}</h2>
                        <p className="oh-card__meta">{formatDateTime(order.order_date)} · {farmName}</p>
                      </div>
                      <div className="oh-card__badges">
                        <StatusBadge status={order.order_status} />
                        {rateMe && <span className="oh-chip oh-chip--rate">To rate</span>}
                        {rated && <span className="oh-chip oh-chip--rated">✓ Rated</span>}
                      </div>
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
                    {order.payment_due_at && order.payment_method === 'GCash' && order.payment_status !== 'Paid' && (!order.gcash_reference || order.payment_rejected_at) && ['Pending', 'Confirmed', 'Ready', 'OutForDelivery'].includes(order.order_status) && (
                      <p className="cf-hint oh-card__hint oh-card__hint--due">Pay by {formatDateTime(order.payment_due_at)}, or the order is cancelled automatically.</p>
                    )}
                    {rateMe && (
                      <p className="cf-hint oh-card__hint oh-card__hint--rate">How was your order? Rate the products to help other buyers and the farmer.</p>
                    )}
                    {order.order_status === 'HandedOver' && (
                      <p className="cf-hint oh-card__hint oh-card__hint--ready">
                        {unpaid
                          ? `${order.delivery_option === 'Pickup' ? 'Picked up' : 'Delivered'}. Your payment is not recorded yet; you can confirm receipt after the farmer records it.`
                          : `${order.delivery_option === 'Pickup' ? 'Picked up' : 'Delivered'}${order.handed_over_at ? ` on ${formatDateTime(order.handed_over_at)}` : ''}. Check your products, then tap Order Received.`}
                      </p>
                    )}
                    {refund && (
                      <p className="cf-hint oh-card__hint oh-card__hint--refund">
                        Refund request {refundNumber(refund.refund_id)} · <RefundStatus status={refund.status} /> <Link to={`/account/refunds?open=${refund.refund_id}`}>View ›</Link>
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
                      {order.order_status === 'HandedOver' && (
                        <button type="button" className="cf-btn cf-btn--primary oh-card__main" disabled={unpaid || busyId === order.order_id} onClick={() => { setReceiveError(''); setReceiving(order) }}>
                          Order Received
                        </button>
                      )}
                      {rateMe && <Link to={`/orders/rate?id=${order.order_id}`} className="cf-btn cf-btn--primary oh-card__main">Rate Product</Link>}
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
        open={Boolean(receiving)}
        busy={Boolean(busyId)}
        error={receiveError}
        title="Have you received your order?"
        text="Please confirm that you have received your order and checked your products."
        confirmLabel="Yes, I Received My Order"
        busyLabel="Saving…"
        onConfirm={receive}
        onCancel={() => !busyId && setReceiving(null)}
      >
        {receiving && <p className="oh-dialog-note">Order {orderNumber(receiving.order_id)} · {receiving.order_items.map((i) => i.products?.product_name ?? 'Product').join(', ')}. If something is missing, choose Cancel and use “Request a Refund” on the order instead.</p>}
      </ConfirmDialog>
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
