import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchOrder, fetchPeople, orderNumber, formatDateTime } from '../lib/orders'
import { peso } from '../lib/pricing'
import { checkPhoto } from '../lib/reports'
import {
  REFUND_REASONS, REFUND_WINDOW_DAYS, refundEligibility, checkRefund, fetchRefunds, uploadRefundPhoto, removeRefundPhotos, submitRefundRequest, refundNumber,
} from '../lib/refunds'
import { RefundStatus } from '../components/RefundBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import './BuyerFlow.css'

// Request a Refund (buyers) — /orders/refund?id=12
// For an order the farmer marked as delivered / picked up. Nothing is refunded automatically:
// eFarm and the farmer review the request, and every step is recorded.
export default function RefundRequest() {
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const orderId = Number(params.get('id'))
  const [order, setOrder] = useState(null)
  const [farmer, setFarmer] = useState(null)
  const [refunds, setRefunds] = useState([])
  const [state, setState] = useState('loading')
  const [sent, setSent] = useState(null) // the created request

  useEffect(() => {
    let live = true
    if (!Number.isInteger(orderId) || orderId <= 0) { setState('missing'); return undefined }
    Promise.all([fetchOrder(orderId), fetchRefunds()])
      .then(async ([row, list]) => {
        if (!live) return
        if (!row || row.buyer_id !== profile.user_id) { setState('missing'); return }
        const people = await fetchPeople([row.farmer_id]).catch(() => ({}))
        if (!live) return
        setOrder(row); setFarmer(people[row.farmer_id] ?? null); setRefunds(list); setState('ready')
      })
      .catch(() => live && setState('error'))
    return () => { live = false }
  }, [orderId, profile.user_id])

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">This page could not be loaded. Please refresh.</p></div>
  if (state === 'missing') {
    return (
      <div className="cf-page"><div className="cf-shell bf">
        <div className="cf-card bf-empty"><h1>Order not found</h1><p>We could not find this order in your account.</p><Link to="/orders" className="cf-btn cf-btn--primary">Back to My Orders</Link></div>
      </div></div>
    )
  }

  const farmName = farmer?.farm_name || farmer?.full_name || 'the farm'
  if (sent) return <Submitted refund={sent} order={order} />

  const can = refundEligibility(order, refunds)
  return (
    <div className="cf-page">
      <div className="cf-shell bf">
        <Link to={`/orders/view?id=${order.order_id}`} className="dp__back">← Order {orderNumber(order.order_id)}</Link>
        <header className="bf-head">
          <h1>Request a Refund</h1>
          <p>Let us know what happened with your order so our team can review your concern.</p>
        </header>
        <OrderStrip order={order} farmName={farmName} />
        {!can.ok ? (
          <div className="cf-card bf-card">
            {can.open ? (
              <>
                <h2 className="bf-card__title">You already have an open request for this order</h2>
                <p className="bf-muted">Refund request {refundNumber(can.open.refund_id)} · <RefundStatus status={can.open.status} /></p>
                <Link to={`/account/refunds?open=${can.open.refund_id}`} className="cf-btn cf-btn--primary">View Refund Request</Link>
              </>
            ) : (
              <>
                <h2 className="bf-card__title">A refund request is not available for this order</h2>
                <p className="bf-muted">{can.why}</p>
                {can.late && <Link to={`/account/reports?new=1&order=${order.order_id}&category=order`} className="cf-btn cf-btn--ghost">Report a problem instead</Link>}
              </>
            )}
          </div>
        ) : (
          <RefundForm order={order} userId={profile.user_id} onSent={setSent} />
        )}
      </div>
    </div>
  )
}

function OrderStrip({ order, farmName }) {
  return (
    <dl className="cf-card bf-strip">
      <div><dt>Order</dt><dd>{orderNumber(order.order_id)}</dd></div>
      <div><dt>Farmer</dt><dd>{farmName}</dd></div>
      <div><dt>{order.delivery_option === 'Pickup' ? 'Picked up' : 'Delivered'}</dt><dd>{order.handed_over_at ? formatDateTime(order.handed_over_at) : '—'}</dd></div>
      <div><dt>Total</dt><dd>{peso(order.total_amount)}</dd></div>
    </dl>
  )
}

function RefundForm({ order, userId, onSent }) {
  const [reason, setReason] = useState('not_received')
  const [picked, setPicked] = useState({}) // order_item_id → quantity missing
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState([])
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  const amount = order.order_items.reduce((sum, i) => sum + (picked[i.order_item_id] || 0) * Number(i.unit_price), 0)
  const toggle = (item, on) => { setPicked((p) => ({ ...p, [item.order_item_id]: on ? item.quantity : 0 })); setErrors((e) => ({ ...e, items: '' })) }
  const setQty = (item, q) => setPicked((p) => ({ ...p, [item.order_item_id]: Math.min(Math.max(q, 1), item.quantity) }))

  function pick(event) {
    const chosen = [...event.target.files]
    event.target.value = ''
    const problems = chosen.map(checkPhoto).filter(Boolean)
    if (problems.length) return setErrors((e) => ({ ...e, photos: problems[0] }))
    if (photos.length + chosen.length > 3) return setErrors((e) => ({ ...e, photos: 'You can attach up to 3 photos.' }))
    setErrors((e) => ({ ...e, photos: '' }))
    setPhotos((list) => [...list, ...chosen.map((file) => ({ file, url: URL.createObjectURL(file) }))])
  }

  async function send(event) {
    event.preventDefault()
    const found = checkRefund({ reason, picked, description })
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    const uploaded = []
    try {
      for (const p of photos) uploaded.push(await uploadRefundPhoto(userId, order.order_id, p.file))
      const id = await submitRefundRequest({ orderId: order.order_id, reason, picked, description, attachments: uploaded })
      onSent({ refund_id: id, order_id: order.order_id, status: 'Submitted', created_at: new Date().toISOString(), amount_requested: amount })
    } catch (err) {
      await removeRefundPhotos(uploaded).catch(() => {})
      setErrors({ form: err.message })
      setBusy(false)
    }
  }

  return (
    <form className="cf-card bf-card bf-form" onSubmit={send} noValidate aria-label="Refund request">
      <fieldset className="bf-field">
        <legend>Reason <span className="cf-req" aria-hidden="true">*</span></legend>
        {REFUND_REASONS.map((r) => (
          <label key={r.value} className={reason === r.value ? 'bf-choice is-on' : 'bf-choice'}>
            <input type="radio" name="rf-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} />
            <span>{r.label}</span>
          </label>
        ))}
        {errors.reason && <p className="cf-error">{errors.reason}</p>}
      </fieldset>

      <fieldset className="bf-field">
        <legend>Which products did you not receive? <span className="cf-req" aria-hidden="true">*</span></legend>
        <ul className="bf-lines">
          {order.order_items.map((item) => {
            const q = picked[item.order_item_id] || 0
            const name = item.products?.product_name ?? 'Product'
            return (
              <li key={item.order_item_id} className={q ? 'is-on' : ''}>
                <label className="bf-lines__pick">
                  <input type="checkbox" checked={q > 0} onChange={(e) => toggle(item, e.target.checked)} aria-label={`I did not receive ${name}`} />
                  {item.products?.image_url ? <img src={item.products.image_url} alt="" /> : <span className="bf-thumb" aria-hidden="true" />}
                  <span className="bf-lines__text">
                    <strong>{name}</strong>
                    <span>Ordered {item.quantity} {item.products?.unit ?? ''} × {peso(item.unit_price)}</span>
                  </span>
                </label>
                {q > 0 && (
                  <div className="bf-qty">
                    <span id={`miss-${item.order_item_id}`}>Missing</span>
                    <button type="button" aria-label={`Fewer missing ${name}`} onClick={() => setQty(item, q - 1)} disabled={q <= 1}>−</button>
                    <output aria-labelledby={`miss-${item.order_item_id}`}>{q}</output>
                    <button type="button" aria-label={`More missing ${name}`} onClick={() => setQty(item, q + 1)} disabled={q >= item.quantity}>+</button>
                    <span className="bf-qty__unit">of {item.quantity} {item.products?.unit ?? ''}</span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {errors.items && <p className="cf-error">{errors.items}</p>}
        {amount > 0 && <p className="bf-amount">Value of the missing products: <strong>{peso(amount)}</strong> <span>(at the prices when you ordered)</span></p>}
      </fieldset>

      <div className="cf-field">
        <label htmlFor="rf-description">What happened? <span className="cf-req" aria-hidden="true">*</span></label>
        <textarea id="rf-description" rows={5} maxLength={2000} value={description} placeholder="e.g. Only one of the two sacks of rice was in the delivery."
          onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: '' })) }} aria-invalid={Boolean(errors.description)} />
        <p className="cf-hint">{description.trim().length}/2000</p>
        {errors.description && <p className="cf-error">{errors.description}</p>}
      </div>

      <div className="cf-field">
        <span className="pb__upload-label">Photos <span className="cf-opt">(optional, up to 3)</span></span>
        <div className="bf-photos">
          {photos.map((p, i) => (
            <span key={p.url} className="bf-photo">
              <img src={p.url} alt={`Photo ${i + 1} to attach`} />
              <button type="button" className="bf-photo__x" aria-label={`Remove photo ${i + 1}`} onClick={() => { URL.revokeObjectURL(p.url); setPhotos((l) => l.filter((x) => x !== p)) }}>×</button>
            </span>
          ))}
          {photos.length < 3 && (
            <label className="bf-add">
              <input type="file" accept="image/jpeg,image/png" multiple onChange={pick} aria-label="Add photos" />
              <span>+ Add photo</span>
            </label>
          )}
        </div>
        <p className="cf-hint">e.g. what you received, or the receipt. JPG or PNG, up to 5 MB each. Only you and eFarm admins can see them.</p>
        {errors.photos && <p className="cf-error">{errors.photos}</p>}
      </div>

      <div className="bf-info">
        <strong>What happens next</strong>
        <p>eFarm and the farmer review your request. The first review is usually within 24 hours. This is the time for the first review, not a promise that a refund will be approved or sent within 24 hours. You will be notified of every update.</p>
      </div>
      {errors.form && <p className="cf-note cf-note--error" role="alert">{errors.form}</p>}
      <div className="bf-actions">
        <Link to={`/orders/view?id=${order.order_id}`} className="cf-btn cf-btn--ghost">Cancel</Link>
        <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit Refund Request'}</button>
      </div>
      <p className="cf-hint bf-window">Refund requests can be sent within {REFUND_WINDOW_DAYS} days after delivery or pick-up.</p>
    </form>
  )
}

function Submitted({ refund, order }) {
  useEffect(() => { window.scrollTo?.(0, 0) }, [])
  return (
    <div className="cf-page">
      <div className="cf-shell bf">
        <section className="cf-card bf-done" aria-labelledby="bf-done-title">
          <span className="bf-done__icon" aria-hidden="true">✓</span>
          <h1 id="bf-done-title">Refund Request Submitted!</h1>
          <p>Your refund request has been successfully submitted. Our admin team and the concerned farmer will review your concern and respond within 24 hours.</p>
          <dl className="bf-done__facts">
            <div><dt>Refund request number</dt><dd>{refundNumber(refund.refund_id)}</dd></div>
            <div><dt>Related order</dt><dd>{orderNumber(order.order_id)}</dd></div>
            <div><dt>Date submitted</dt><dd>{formatDateTime(refund.created_at)}</dd></div>
            <div><dt>Current status</dt><dd><RefundStatus status={refund.status} /></dd></div>
            <div><dt>Expected response</dt><dd>First review within 24 hours</dd></div>
          </dl>
          <p className="cf-hint">The 24 hours are for eFarm’s first review. A refund is only sent after the request is approved.</p>
          <div className="bf-actions bf-actions--center">
            <Link to={`/orders/view?id=${order.order_id}`} className="cf-btn cf-btn--primary">Back to Order Details</Link>
            <Link to={`/account/refunds?open=${refund.refund_id}`} className="cf-btn cf-btn--ghost">View Refund Request</Link>
          </div>
        </section>
      </div>
    </div>
  )
}
