import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useCart } from '../context/CartContext'
import { peso } from '../lib/pricing'
import { formatDateTime, STATUS_TEXT } from '../lib/orders'
import { paymentState, PAYMENT_LABEL } from '../lib/payments'
import { planRepurchase } from '../lib/repurchase'
import './ConsumerPages.css'

// Small shared pieces for the consumer order pages (My Orders, Order Details, Thank You).

// Status badge with the colour of the real stored status
export function StatusBadge({ status }) {
  return <span className={`st st--${(status || '').toLowerCase()}`}>{STATUS_TEXT[status] ?? status}</span>
}

// Pass the order to also show "For verification" (GCash details sent, not yet checked by the farmer).
// The stored payment_status stays Unpaid until the farmer marks it Paid.
export function PaymentBadge({ status, order }) {
  const state = order ? paymentState(order) : status === 'Paid' ? 'paid' : 'waiting'
  return <span className={`pay pay--${state === 'paid' ? 'paid' : state === 'verify' ? 'verify' : state === 'rejected' ? 'rejected' : 'unpaid'}`}>{PAYMENT_LABEL[state]}</span>
}

// Pay with GCash (QR code, number with Copy, reference + optional receipt photo): components/PaymentBox.jsx
export { default as GcashBox } from './PaymentBox'

// Repurchase (completed orders only): adds the same products to the EXISTING cart at today's prices.
// It never places an order or takes a payment; the buyer reviews the cart and checks out as usual.
export function RepurchaseButton({ order, compact = false }) {
  const { items, addItem } = useCart()
  const [state, setState] = useState('idle') // idle | working | done | error
  const [result, setResult] = useState(null)
  const noteRef = useRef(null)

  // Bring the result into view (it can appear below the fold on long pages)
  useEffect(() => {
    if (state === 'done' || state === 'error') noteRef.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [state])

  if (order.order_status !== 'Completed') return null

  async function run() {
    setState('working')
    try {
      const plan = await planRepurchase(order, items)
      plan.add.forEach(({ product, quantity }) => addItem(product, quantity))
      setResult(plan)
      setState('done')
    } catch (err) {
      setResult({ error: err.message })
      setState('error')
    }
  }

  return (
    <div className={compact ? 'rp rp--compact' : 'rp'}>
      <button type="button" className={compact ? 'cf-btn cf-btn--ghost rp__btn' : 'cf-btn cf-btn--primary rp__btn'} onClick={run} disabled={state === 'working'}>
        <RepeatIcon /> {state === 'working' ? 'Checking availability…' : 'Repurchase'}
      </button>
      {state === 'error' && <p ref={noteRef} className="cf-note cf-note--error rp__note" role="alert">Could not check the products right now. {result?.error}</p>}
      {state === 'done' && result && (
        <div ref={noteRef} className={result.add.length ? 'rp__note cf-note cf-note--ok' : 'rp__note cf-note'} role="status">
          {result.add.length > 0 ? (
            <p>
              <strong>
                Added {result.add.length} {result.add.length === 1 ? 'product' : 'products'} to your cart
              </strong>{' '}
              ({result.add.map((a) => `${a.product.name} × ${a.quantity} ${a.product.unit}`).join(', ')}). Nothing has been ordered yet.
            </p>
          ) : (
            <p><strong>Nothing could be added to your cart.</strong></p>
          )}
          {result.limited.length > 0 && (
            <ul>{result.limited.map((l) => <li key={l.name}>{l.name}: only {l.quantity} of {l.wanted} {l.unit} added (stock limit).</li>)}</ul>
          )}
          {result.skipped.length > 0 && (
            <ul>{result.skipped.map((s) => <li key={s.name}>{s.name} was not added: {s.reason}.</li>)}</ul>
          )}
          {result.priceChanges.length > 0 && (
            <p className="rp__prices">
              Today’s prices apply: {result.priceChanges.map((c) => `${c.name} ${peso(c.before)} → ${peso(c.now)}/${c.unit}`).join(', ')}.
            </p>
          )}
          {result.add.length > 0 && (
            <Link to="/cart" className="cf-btn cf-btn--primary rp__cart">Review cart</Link>
          )}
        </div>
      )}
    </div>
  )
}

// Timeline built ONLY from what the database recorded (approved flow, SQL 16):
//   placed → (GCash) payment submitted → payment verified → confirmed · preparing
//   → ready for pick-up | out for delivery → picked up | delivered → received → completed
// Cash orders are paid at handover, so their payment step comes after "picked up / delivered".
// Steps that do not apply to the delivery method are never shown.
// viewer: 'buyer' (default) or 'farmer' — only the helper notes under each step change.
export function OrderTimeline({ order, viewer = 'buyer' }) {
  const farmerView = viewer === 'farmer'
  const s = order.order_status
  const cancelled = s === 'Cancelled'
  const completed = s === 'Completed'
  const pickup = order.delivery_option === 'Pickup'
  const gcash = order.payment_method === 'GCash'
  const legacyDone = completed && !order.handed_over_at // finished before tracking existed (no handover record)
  const confirmed = ['Confirmed', 'Ready', 'OutForDelivery', 'HandedOver', 'Completed'].includes(s) || Boolean(order.confirmed_at)
  const ready = s === 'Ready' || Boolean(order.ready_at) || (pickup && (s === 'HandedOver' || (completed && !legacyDone)))
  const outForDelivery = s === 'OutForDelivery' || Boolean(order.out_for_delivery_at)
  const handedOver = s === 'HandedOver' || Boolean(order.handed_over_at)
  const received = Boolean(order.received_at)
  const paid = order.payment_status === 'Paid'
  const submitted = Boolean(order.payment_submitted_at || order.gcash_reference)
  const when = (value, done) => (done ? (value ? formatDateTime(value) : 'Time not recorded') : '')
  const state = (done) => (done ? 'done' : cancelled ? 'skipped' : 'waiting')
  const handName = pickup ? 'Picked up' : 'Delivered'

  const paymentSteps = gcash ? [
    { key: 'submitted', title: 'Payment submitted', state: state(submitted || paid), time: when(order.payment_submitted_at, submitted),
      note: submitted || paid ? (order.gcash_reference ? `GCash reference ${order.gcash_reference}` : '') : cancelled ? 'No payment details sent' : farmerView ? 'Waiting for the buyer’s GCash payment' : 'Send your GCash payment details' },
    { key: 'verified', title: 'Payment verified', state: state(paid), time: when(order.paid_at, paid),
      note: paid ? '' : order.payment_rejected_at ? 'Not verified: the buyer was asked to check' : submitted && !cancelled ? (farmerView ? 'Check it in your GCash app' : 'The farmer is checking your payment') : '' },
  ] : []

  const steps = [
    { key: 'placed', title: 'Order placed', state: 'done', time: formatDateTime(order.order_date) },
    ...paymentSteps,
    { key: 'confirmed', title: confirmed && !handedOver && !completed ? 'Order confirmed · preparing' : 'Order confirmed', state: state(confirmed), time: when(order.confirmed_at, confirmed),
      note: confirmed ? '' : cancelled ? 'Not confirmed' : farmerView ? 'Waiting for you to confirm' : 'Waiting for the farmer' },
    !legacyDone && pickup && { key: 'ready', title: 'Ready for pick-up', state: state(ready), time: when(order.ready_at, ready),
      note: ready ? (farmerView || handedOver ? '' : 'Arrange the pick-up time with the farm') : cancelled ? '' : farmerView ? 'Mark ready when the order is packed' : 'The farmer will tell you when it is ready' },
    !legacyDone && !pickup && { key: 'out', title: 'Out for delivery', state: state(outForDelivery || handedOver), time: when(order.out_for_delivery_at, outForDelivery || handedOver),
      note: outForDelivery || handedOver || cancelled ? '' : farmerView ? 'Mark it when you leave to deliver' : 'The farmer will tell you when it is on the way' },
    !legacyDone && { key: 'handed', title: handName, state: state(handedOver), time: when(order.handed_over_at, handedOver),
      note: handedOver || cancelled ? '' : farmerView ? `Mark ${handName.toLowerCase()} when the buyer has the order` : `Recorded by the farmer when you get your order` },
    !gcash && { key: 'cash', title: 'Paid in cash', state: state(paid), time: when(order.paid_at, paid),
      note: paid || cancelled ? '' : farmerView ? 'Mark as paid when you receive the cash' : `Pay in cash on ${pickup ? 'pick-up' : 'delivery'}` },
    !legacyDone && { key: 'received', title: 'Order received', state: state(received || (completed && order.auto_completed)), time: received ? formatDateTime(order.received_at) : '',
      note: received ? (farmerView ? 'Confirmed by the buyer' : 'You confirmed receiving it') : completed && order.auto_completed ? 'Not confirmed by the buyer; completed automatically 7 days after handover' : cancelled ? '' : handedOver ? (farmerView ? 'Waiting for the buyer to confirm' : 'Tap “Order Received” after checking your products') : '' },
    cancelled
      ? { key: 'cancelled', title: 'Cancelled', state: 'cancelled', time: when(order.cancelled_at, true), note: order.cancel_reason ? `Reason: ${order.cancel_reason}` : '' }
      : { key: 'completed', title: 'Completed', state: completed ? 'done' : 'waiting', time: when(order.completed_at, completed) },
  ].filter(Boolean)
    // a cancelled order does not list the delivery steps that never happened
    .filter((step) => !(cancelled && step.state === 'skipped' && ['ready', 'out', 'handed', 'cash', 'received'].includes(step.key)))

  return (
    <ol className="tl">
      {steps.map((step) => (
        <li key={step.key} className={`tl__step tl__step--${step.state}`}>
          <span className="tl__dot" aria-hidden="true">
            {step.state === 'done' ? '✓' : step.state === 'cancelled' ? '✕' : ''}
          </span>
          <div className="tl__text">
            <strong>{step.title}</strong>
            {step.time && <span className="tl__time">{step.time}</span>}
            {step.note && <span className="tl__note">{step.note}</span>}
            <span className="sr-only">
              {step.state === 'done' ? ' (done)' : step.state === 'waiting' ? ' (not yet)' : step.state === 'cancelled' ? '' : ' (did not happen)'}
            </span>
          </div>
        </li>
      ))}
    </ol>
  )
}

function RepeatIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </svg>
  )
}
