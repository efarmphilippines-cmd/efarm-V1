import { useEffect, useState } from 'react'
import { formatDateTime } from '../lib/orders'
import { signedUrl, RECEIPT_BUCKET, receiptLine, sendReceipt, fetchPaymentEvents, EVENT_LABEL } from '../lib/payments'
import { peso } from '../lib/pricing'
import './PaymentBox.css'

// What the buyer sent (farmer order page / admin): reference, time, and the receipt photo if any.
// It is shown for checking only; the farmer still verifies the payment in their own GCash app.
export function PaymentReview({ order }) {
  const [url, setUrl] = useState('')
  const [state, setState] = useState(order.receipt_path ? 'loading' : 'none')
  useEffect(() => {
    let cancelled = false
    if (!order.receipt_path) {
      setState('none')
      return undefined
    }
    signedUrl(RECEIPT_BUCKET, order.receipt_path)
      .then((u) => { if (!cancelled) { setUrl(u); setState(u ? 'ready' : 'error') } })
      .catch(() => !cancelled && setState('error'))
    return () => {
      cancelled = true
    }
  }, [order.receipt_path])

  return (
    <div className="prv" aria-label="Buyer's payment details">
      <p className="prv__title">Buyer’s payment details</p>
      <dl className="prv__facts">
        <div><dt>Expected amount</dt><dd><strong>{peso(order.total_amount)}</strong></dd></div>
        <div><dt>Reference no.</dt><dd className="pb__ref">{order.gcash_reference}</dd></div>
        <div><dt>Sent</dt><dd>{order.payment_submitted_at ? formatDateTime(order.payment_submitted_at) : 'Time not recorded'}</dd></div>
        <div>
          <dt>Receipt photo</dt>
          <dd>
            {state === 'none' && <span className="dp-rows__soft">None uploaded</span>}
            {state === 'loading' && '…'}
            {state === 'error' && <span className="dp-rows__soft">Could not be opened</span>}
            {state === 'ready' && (
              <a href={url} target="_blank" rel="noreferrer" className="prv__receipt">
                <img src={url} alt="Buyer's GCash receipt" />
                Open receipt ↗
              </a>
            )}
          </dd>
        </div>
        {order.payment_rejected_at && (
          <div><dt>Not verified</dt><dd className="prv__rejected">{formatDateTime(order.payment_rejected_at)}: {order.payment_reject_reason}</dd></div>
        )}
      </dl>
      <p className="prv__check">Before confirming: open your GCash app and check that <strong>{peso(order.total_amount)}</strong> with reference <strong>{order.gcash_reference}</strong> arrived. The receipt photo is supporting evidence only.</p>
    </div>
  )
}

// Who verified the payment (farmer page / admin): "You" or "an eFarm admin"
export function verifiedByText(order, viewerId) {
  if (order.payment_status !== 'Paid' || !order.payment_verified_by) return ''
  const who = order.payment_verified_by === viewerId ? 'you' : order.payment_verified_by === order.farmer_id ? 'the farmer' : 'an eFarm admin'
  return `Verified by ${who}${order.paid_at ? ` · ${formatDateTime(order.paid_at)}` : ''}`
}

// Every payment step of the order (needs SQL 12), oldest first
export function PaymentHistory({ order, viewer = 'farmer' }) {
  const [events, setEvents] = useState(null)
  const changeKey = [order.payment_submitted_at, order.payment_rejected_at, order.payment_status].join('|')
  useEffect(() => {
    let cancelled = false
    fetchPaymentEvents(order.order_id).then((rows) => !cancelled && setEvents(rows)).catch(() => !cancelled && setEvents([]))
    return () => {
      cancelled = true
    }
  }, [order.order_id, changeKey])
  if (!events || events.length === 0) return null
  const who = (id) => (id === order.buyer_id ? (viewer === 'buyer' ? 'You' : 'Buyer') : id === order.farmer_id ? (viewer === 'farmer' ? 'You' : 'Farmer') : 'eFarm admin')
  return (
    <details className="ph-wrap">
      <summary>Payment history ({events.length})</summary>
      <ol className="ph">
        {events.map((e) => (
          <li key={e.event_id}>
            <span className={`ph__dot ph__dot--${e.kind}`} aria-hidden="true" />
            <div>
              <strong>{EVENT_LABEL[e.kind]}</strong>
              <span>{formatDateTime(e.created_at)} · {who(e.actor_id)}{e.reference ? ` · Ref ${e.reference}` : ''}</span>
              {e.reason && <span> · “{e.reason}”</span>}
            </div>
          </li>
        ))}
      </ol>
    </details>
  )
}

// E-receipt email state after the order is Paid, with "Send e-receipt" when it was not sent (or failed)
export function ReceiptStatus({ order, onChanged, onResult }) {
  const [busy, setBusy] = useState(false)
  const line = receiptLine(order)
  if (!line) return null
  const canSend = order.receipt_email_status !== 'sent' && order.receipt_email_status !== 'sending'

  async function send() {
    setBusy(true)
    const result = await sendReceipt(order.order_id)
    setBusy(false)
    onResult?.(result.status === 'sent'
      ? { type: 'ok', text: 'The e-receipt was emailed to the buyer.' }
      : result.status === 'already'
        ? { type: 'ok', text: 'The e-receipt was already sent.' }
        : { type: 'error', text: `The e-receipt was not sent${result.message ? `: ${result.message}` : '.'}` })
    await onChanged?.()
  }

  return (
    <div className={`prv-mail prv-mail--${line.tone}`} role="status">
      <span>
        {line.text}
        {order.receipt_no && <> Receipt no. <strong>{order.receipt_no}</strong>.</>}
        {order.receipt_emailed_at && <> Sent {formatDateTime(order.receipt_emailed_at)}.</>}
      </span>
      {canSend && (
        <button type="button" className="cf-link" onClick={send} disabled={busy}>
          {busy ? 'Sending…' : order.receipt_email_status === 'failed' ? 'Send e-receipt again' : 'Send e-receipt'}
        </button>
      )}
    </div>
  )
}
