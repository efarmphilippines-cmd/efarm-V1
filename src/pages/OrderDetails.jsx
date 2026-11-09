import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { fetchOrder, fetchPeople, cancelOrder, confirmReceived, orderNumber, formatDateTime, DELIVERY_LABEL, paymentLabel, STATUS_HINT } from '../lib/orders'
import { peso } from '../lib/pricing'
import { mapLink } from '../lib/mapbox'
import ConfirmDialog from '../components/ConfirmDialog'
import { PaymentHistory } from '../components/PaymentReview'
import { fetchMyReviews } from '../lib/reviews'
import { fetchRefunds, refundEligibility, refundNumber } from '../lib/refunds'
import { RefundStatus } from '../components/RefundBits'
import { useCancellationRules, fetchCancelRequests, requestCancellation, CAN_REQUEST } from '../lib/cancellations'
import { useAuth } from '../context/AuthContext'
import { StatusBadge, PaymentBadge, GcashBox, RepurchaseButton, OrderTimeline } from '../components/OrderBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'

// Order Details (buyers) — /orders/view?id=12 — for EVERY status.
// Sections: Available actions (only the ones that fit the status) · Order information · Products ·
// Delivery / pick-up · Contact · Order progress · Payment information.
// Everything shown comes from what was saved WITH the order: item prices at the time of purchase,
// the contact details and address used for that order, the confirmed map pin and the real event times.
// (The database only returns the order to its own buyer.)
export default function OrderDetails() {
  const [searchParams] = useSearchParams()
  const id = Number(searchParams.get('id'))
  const [order, setOrder] = useState(null)
  const [farmer, setFarmer] = useState(null)
  const [state, setState] = useState('loading')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [receiveError, setReceiveError] = useState('')
  const [reviewedIds, setReviewedIds] = useState(null)
  const [refunds, setRefunds] = useState([])
  const { profile } = useAuth()
  const navigate = useNavigate()
  const rules = useCancellationRules()
  const [cancelReqs, setCancelReqs] = useState([])
  const [asking, setAsking] = useState(false) // "Request cancellation" dialog
  const [askReason, setAskReason] = useState('')
  const [askError, setAskError] = useState('')

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) {
      setState('missing')
      return
    }
    try {
      const row = await fetchOrder(id)
      if (!row) {
        setState('missing')
        return
      }
      const people = await fetchPeople([row.farmer_id])
      const [mine, asked] = await Promise.all([
        row.order_status === 'Completed' ? fetchMyReviews(row.buyer_id, row.order_id).catch(() => null) : Promise.resolve([]),
        fetchRefunds().catch(() => []),
      ])
      setReviewedIds(mine ? new Set(mine.map((r) => r.order_item_id)) : null)
      setRefunds(asked.filter((r) => r.order_id === row.order_id))
      setCancelReqs(await fetchCancelRequests(row.order_id).catch(() => []))
      setOrder(row)
      setFarmer(people[row.farmer_id] ?? null)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  async function cancel() {
    setBusy(true)
    setNotice(null)
    try {
      await cancelOrder(order.order_id)
      setNotice({ type: 'ok', text: 'Your order was cancelled.' })
      await load()
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
    setBusy(false)
    setCancelOpen(false)
  }

  // "Order Received" → confirm → Rate Products (the buyer may leave and rate later from My Orders › To rate)
  async function receive() {
    setBusy(true)
    setReceiveError('')
    try {
      await confirmReceived(order.order_id)
      navigate(`/orders/rate?id=${order.order_id}&received=1`)
    } catch (error) {
      setReceiveError(error.message)
      setBusy(false)
    }
  }

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading the order…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">This order could not be loaded. Please refresh the page.</p></div>
  if (state === 'missing') {
    return (
      <div className="cf-page">
        <div className="cf-shell od">
          <div className="cf-card od-missing">
            <h1>Order not found</h1>
            <p>We could not find this order in your account.</p>
            <Link to="/orders" className="cf-btn cf-btn--primary">Back to My Orders</Link>
          </div>
        </div>
      </div>
    )
  }

  async function askCancel() {
    if (askReason.trim().length < 5) return setAskError('Tell the farmer why (at least 5 characters).')
    setBusy(true)
    setAskError('')
    try {
      await requestCancellation(order.order_id, askReason)
      setAsking(false)
      setAskReason('')
      setNotice({ type: 'ok', text: 'Your cancellation request was sent to the farmer. You will be notified of the answer.' })
      await load()
    } catch (error) {
      setAskError(error.message)
    }
    setBusy(false)
    return undefined
  }

  // older review links (…&focus=reviews) now open the Rate Products page
  if (searchParams.get('focus') === 'reviews') return <Navigate to={`/orders/rate?id=${order.order_id}`} replace />

  const farmName = farmer?.farm_name || farmer?.full_name || 'the farm'
  const status = order.order_status
  const handName = order.delivery_option === 'Pickup' ? 'picked up' : 'delivered'
  const unpaid = order.payment_status !== 'Paid'
  const toRate = status === 'Completed' && reviewedIds && order.order_items.some((i) => !reviewedIds.has(i.order_item_id))
  const refundCan = refundEligibility(order, refunds)
  const lastRefund = refunds[0]
  const pendingCancel = cancelReqs.find((r) => r.status === 'Pending')
  const lastCancel = cancelReqs[0]
  const canAskCancel = rules.active && CAN_REQUEST.includes(status) && !pendingCancel
  const awaitingCheck = order.gcash_reference && !order.payment_rejected_at
  const showDeadline = order.payment_due_at && unpaid && order.payment_method === 'GCash' && !['Cancelled', 'Completed', 'HandedOver'].includes(status)
  const doorToDoor = order.delivery_option === 'Farmer delivery'
  const subtotal = order.order_items.reduce((sum, i) => sum + Number(i.subtotal), 0)

  return (
    <div className="cf-page">
      <div className="cf-shell od">
        <Link to="/orders" className="dp__back od__back">← My Orders</Link>
        <header className="od__head">
          <div>
            <h1>Order {orderNumber(order.order_id)}</h1>
            <p>Placed {formatDateTime(order.order_date)} · {farmName}</p>
          </div>
          <div className="od__status">
            <StatusBadge status={order.order_status} />
            <span className="od__hint">{STATUS_HINT[order.order_status]}</span>
            {order.order_status === 'Cancelled' && order.cancel_reason && <span className="od__hint od__reason">Reason: {order.cancel_reason}</span>}
          </div>
        </header>

        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}

        <div className="od__grid">
          <div className="od__main">
            {order.payment_method === 'GCash' && order.payment_status !== 'Paid' && order.order_status !== 'Cancelled' && (
              <div className="cf-card od-paybox"><GcashBox order={order} farmer={farmer} onChanged={load} /></div>
            )}
            <section className={`cf-card od-next${status === 'HandedOver' || toRate ? ' od-next--focus' : ''}`} aria-labelledby="od-next-title">
              <h2 id="od-next-title" className="od__title">Available actions</h2>
              <p className="od-next__text">
                {status === 'Pending' && 'The farmer has not confirmed your order yet. You can still cancel it.'}
                {['Confirmed', 'Ready', 'OutForDelivery'].includes(status) && (status === 'Ready'
                  ? `Your order is ready for pick-up at ${farmName}.${farmer?.contact_number ? ` Contact the farm at ${farmer.contact_number} to arrange the time.` : ''}`
                  : status === 'OutForDelivery' ? 'Your order is on the way.' : `${farmName} is preparing your order. To change it now, contact the farm.`)}
                {status === 'HandedOver' && (unpaid
                  ? `${farmName} marked your order as ${handName}. Your payment is not recorded yet; you can confirm receipt after the farmer records it.`
                  : `${farmName} marked your order as ${handName}${order.handed_over_at ? ` on ${formatDateTime(order.handed_over_at)}` : ''}. Please check your products, then confirm.`)}
                {status === 'Completed' && (toRate ? 'Thank you for confirming. How were the products? Your rating helps other buyers and the farmer.' : 'This order is completed. Thank you for supporting local farmers!')}
                {status === 'Cancelled' && (order.auto_cancelled ? 'This order was cancelled automatically because no GCash payment details arrived by the deadline.' : 'This order was cancelled.')}
              </p>
              {showDeadline && (
                <p className={awaitingCheck ? 'od-next__deadline' : 'od-next__deadline is-due'}>
                  {awaitingCheck
                    ? 'The farmer is checking your payment details. Your order is not cancelled automatically while they check.'
                    : `Send your GCash payment details by ${formatDateTime(order.payment_due_at)}, or the order is cancelled automatically.`}
                </p>
              )}
              {pendingCancel && <p className="od-next__deadline">You asked to cancel this order on {formatDateTime(pendingCancel.created_at)}. Waiting for the farmer’s answer.</p>}
              {!pendingCancel && lastCancel?.status === 'Declined' && CAN_REQUEST.includes(status) && <p className="od-next__deadline">Your cancellation request was declined: {lastCancel.reply}</p>}
              <div className="od-next__actions">
                {status === 'HandedOver' && (
                  <button type="button" className="cf-btn cf-btn--primary" disabled={unpaid} onClick={() => { setReceiveError(''); setReceiveOpen(true) }}>Order Received</button>
                )}
                {toRate && <Link to={`/orders/rate?id=${order.order_id}`} className="cf-btn cf-btn--primary">Rate Product</Link>}
                {status === 'Completed' && reviewedIds && !toRate && <Link to={`/orders/rate?id=${order.order_id}`} className="cf-btn cf-btn--ghost">✓ Rated · View your reviews</Link>}
                {refundCan.ok && <Link to={`/orders/refund?id=${order.order_id}`} className="cf-btn cf-btn--ghost">Request a Refund</Link>}
                {lastRefund && <Link to={`/account/refunds?open=${lastRefund.refund_id}`} className="cf-btn cf-btn--ghost od-next__refund">View Refund Request <span>{refundNumber(lastRefund.refund_id)}</span> <RefundStatus status={lastRefund.status} /></Link>}
                {status === 'Pending' && <button type="button" className="cf-btn cf-btn--ghost od-actions__cancel" onClick={() => setCancelOpen(true)}>Cancel order</button>}
                {canAskCancel && <button type="button" className="cf-btn cf-btn--ghost od-actions__cancel" onClick={() => { setAskError(''); setAsking(true) }}>Request cancellation</button>}
                <RepurchaseButton order={order} />
              </div>
            </section>

            <section className="cf-card" aria-labelledby="od-info">
              <h2 id="od-info" className="od__title">Order information</h2>
              <dl className="od-facts">
                <div><dt>Order number</dt><dd>{orderNumber(order.order_id)}</dd></div>
                <div><dt>Order date</dt><dd>{formatDateTime(order.order_date)}</dd></div>
                <div><dt>Status</dt><dd><StatusBadge status={status} /></dd></div>
                <div><dt>Farmer</dt><dd>{farmName}{farmer?.farm_name && farmer?.full_name ? ` · ${farmer.full_name}` : ''}</dd></div>
              </dl>
            </section>

            <section className="cf-card" aria-labelledby="od-items">
              <h2 id="od-items" className="od__title">Products</h2>
              <ul className="od-items">
                {order.order_items.map((item) => (
                  <li key={item.order_item_id}>
                    {item.products?.image_url ? <img src={item.products.image_url} alt="" /> : <span className="od-items__none" aria-hidden="true" />}
                    <div className="od-items__text">
                      <strong>{item.products?.product_name ?? 'Product'}</strong>
                      <span>{item.quantity} {item.products?.unit ?? ''} × {peso(item.unit_price)}</span>
                    </div>
                    <span className="od-items__sub">{peso(item.subtotal)}</span>
                  </li>
                ))}
              </ul>
              <p className="od-items__total"><span>Subtotal</span><strong>{peso(subtotal)}</strong></p>
              <p className="cf-hint">Prices shown are the prices when you ordered.</p>
            </section>

            <section className="cf-card" aria-labelledby="od-delivery">
              <h2 id="od-delivery" className="od__title">{DELIVERY_LABEL[order.delivery_option] ?? order.delivery_option}</h2>
              {doorToDoor ? (
                <dl className="od-facts">
                  <div><dt>Deliver to</dt><dd>{order.delivery_address || 'No address was saved with this order (older order).'}</dd></div>
                  <div>
                    <dt>Map pin</dt>
                    <dd>
                      {order.delivery_lat != null ? (
                        <>
                          <a href={mapLink(order.delivery_lat, order.delivery_lng)} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
                          <span className="od-coords">{Number(order.delivery_lat).toFixed(6)}, {Number(order.delivery_lng).toFixed(6)}</span>
                        </>
                      ) : 'No map pin was confirmed for this order'}
                    </dd>
                  </div>
                  {order.delivery_instructions && <div><dt>Instructions</dt><dd>{order.delivery_instructions}</dd></div>}
                </dl>
              ) : (
                <dl className="od-facts">
                  <div><dt>Pick up at</dt><dd><strong>{farmName}</strong>{farmer?.farm_location ? ` · ${farmer.farm_location}` : ' · The farmer has not added a farm location. They will contact you with pickup details.'}</dd></div>
                  {order.notes && <div><dt>Your note</dt><dd>{order.notes}</dd></div>}
                </dl>
              )}
            </section>

            <section className="cf-card" aria-labelledby="od-contact">
              <h2 id="od-contact" className="od__title">Contact information</h2>
              {order.contact_name ? (
                <dl className="od-facts">
                  <div><dt>Full name</dt><dd>{order.contact_name}</dd></div>
                  <div><dt>Contact number</dt><dd>{order.contact_number}</dd></div>
                  <div><dt>Email</dt><dd>{order.contact_email}</dd></div>
                </dl>
              ) : (
                <p className="cf-hint">This older order was placed before contact details were saved with each order.</p>
              )}
              {farmer?.contact_number && order.order_status !== 'Cancelled' && (
                <p className="cf-hint od__farm-contact">Questions? Contact {farmName} at {farmer.contact_number}.</p>
              )}
            </section>
          </div>

          <aside className="od__side">
            <section className="cf-card" aria-labelledby="od-progress">
              <h2 id="od-progress" className="od__title">Order progress</h2>
              <OrderTimeline order={order} />
            </section>

            <section className="cf-card od-pay" aria-labelledby="od-payment">
              <h2 id="od-payment" className="od__title">Payment information</h2>
              <dl className="dp-rows">
                <div><dt>Subtotal</dt><dd>{peso(subtotal)}</dd></div>
                <div><dt>Delivery fee</dt><dd className="dp-rows__soft">{doorToDoor ? 'Arranged with farmer' : 'None (pick up)'}</dd></div>
                <div><dt>Payment method</dt><dd>{paymentLabel(order)}</dd></div>
                <div><dt>Payment status</dt><dd><PaymentBadge status={order.payment_status} order={order} /></dd></div>
                {order.payment_method === 'GCash' && <div><dt>Payment reference</dt><dd>{order.gcash_reference || <span className="dp-rows__soft">Not sent yet</span>}</dd></div>}
                <div className="dp-rows__total"><dt>Total</dt><dd>{peso(order.total_amount)}</dd></div>
                {order.refund_reference && <div className="od-refund-row"><dt>Refund recorded</dt><dd>{peso(order.refund_amount)} · ref {order.refund_reference}</dd></div>}
              </dl>
              {order.payment_method === 'GCash' && <PaymentHistory order={order} viewer="buyer" />}
              {order.payment_status === 'Paid' && (
                <Link to={`/orders/receipt?id=${order.order_id}`} className="cf-btn cf-btn--ghost od-receipt-link">View e-receipt{order.receipt_no ? ` (${order.receipt_no})` : ''}</Link>
              )}
              <p className="cf-hint od-policy-link"><Link to={`/account/reports?new=1&order=${order.order_id}`}>Report a problem</Link> · <Link to="/policy/cancellation">Cancellation Policy</Link>{order.policy_version ? ` (you accepted version ${order.policy_version})` : ''}</p>
            </section>
          </aside>
        </div>
      </div>

      <ConfirmDialog
        open={receiveOpen}
        busy={busy}
        error={receiveError}
        title="Have you received your order?"
        text="Please confirm that you have received your order and checked your products."
        confirmLabel="Yes, I Received My Order"
        busyLabel="Saving…"
        onConfirm={receive}
        onCancel={() => !busy && setReceiveOpen(false)}
      >
        <p className="oh-dialog-note">Order {orderNumber(order.order_id)}. If something is missing, choose Cancel and use “Request a Refund” instead.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={asking}
        busy={busy}
        error={askError}
        title="Ask the farmer to cancel this order?"
        text={`The farmer of ${orderNumber(order.order_id)} will approve or decline your request.${order.payment_status === 'Paid' ? ' If it is approved, the farmer returns your payment and records the refund.' : ''}`}
        confirmLabel="Send request"
        busyLabel="Sending…"
        cancelLabel="Keep order"
        onConfirm={askCancel}
        onCancel={() => !busy && setAsking(false)}
      >
        <div className="cf-field">
          <label htmlFor="od-cancel-reason">Why do you want to cancel?</label>
          <textarea id="od-cancel-reason" rows={3} maxLength={300} value={askReason} onChange={(e) => { setAskReason(e.target.value); setAskError('') }} placeholder="e.g. I will not be home this week" />
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={cancelOpen}
        busy={busy}
        title="Cancel this order?"
        text={`Order ${orderNumber(order.order_id)} will be cancelled and the farmer will no longer prepare it.`}
        confirmLabel="Yes, cancel order"
        busyLabel="Cancelling…"
        cancelLabel="Keep order"
        onConfirm={cancel}
        onCancel={() => !busy && setCancelOpen(false)}
      />
    </div>
  )
}
