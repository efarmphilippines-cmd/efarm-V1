import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { peso } from '../lib/pricing'
import { formatDateTime } from '../lib/orders'
import {
  paymentState, gcashNumberOf, signedUrl, QR_BUCKET, RECEIPT_BUCKET, prepareReceipt, uploadReceipt, removeFile,
  submitPayment, checkReference,
} from '../lib/payments'
import './PaymentBox.css'

// Pay with GCash (buyers) — on the Thank You page, Order Details and (short version) My Orders.
//   1. The farmer's GCash QR code (if they uploaded one) and GCash number with a Copy button.
//   2. The buyer pays in their own GCash app, then sends the reference number (+ optional receipt photo).
//   3. The order shows "For verification" until the FARMER checks it and marks it Paid.
// Sending details never marks an order as paid (the database refuses that too).
export default function PaymentBox({ order, farmer, onChanged, compact = false }) {
  const state = paymentState(order)
  const isGcash = order.payment_method === 'GCash'
  if (!isGcash || order.order_status === 'Cancelled' || state === 'paid') return null
  if (compact) {
    return (
      <p className={state === 'verify' ? 'pb-line pb-line--verify' : state === 'rejected' ? 'pb-line pb-line--rejected' : 'pb-line'}>
        {state === 'verify'
          ? <>Payment details sent ({order.gcash_reference}). Waiting for the farmer to verify.</>
          : state === 'rejected'
            ? <>The farmer could not verify your payment: {order.payment_reject_reason}</>
            : <>Waiting for your GCash payment of <strong>{peso(order.total_amount)}</strong>.</>}{' '}
        <Link to={`/orders/view?id=${order.order_id}`}>{state === 'verify' ? 'View' : state === 'rejected' ? 'Check and resend' : 'Pay now'} ›</Link>
      </p>
    )
  }
  return <FullBox order={order} farmer={farmer} onChanged={onChanged} state={state} />
}

function FullBox({ order, farmer, onChanged, state }) {
  const { profile } = useAuth()
  const farmName = farmer?.farm_name || farmer?.full_name || 'the farm'
  const number = gcashNumberOf(farmer)
  const [qr, setQr] = useState({ state: farmer?.gcash_qr_path ? 'loading' : 'none', url: '' })
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(state !== 'verify')

  useEffect(() => {
    let cancelled = false
    if (!farmer?.gcash_qr_path) {
      setQr({ state: 'none', url: '' })
      return undefined
    }
    signedUrl(QR_BUCKET, farmer.gcash_qr_path)
      .then((url) => !cancelled && setQr({ state: url ? 'ready' : 'error', url }))
      .catch(() => !cancelled && setQr({ state: 'error', url: '' }))
    return () => {
      cancelled = true
    }
  }, [farmer?.gcash_qr_path])

  async function copy() {
    try {
      await navigator.clipboard.writeText(number)
    } catch {
      // older browsers: select a hidden field and copy
      const field = document.createElement('textarea')
      field.value = number
      document.body.appendChild(field)
      field.select()
      document.execCommand?.('copy')
      field.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="pb" aria-label="Pay with GCash">
      <div className="pb__head">
        <div>
          <h3>Pay with GCash</h3>
          <p>Pay {farmName} directly, then send your payment details below.</p>
        </div>
        <p className="pb__amount"><span>Amount to pay</span><strong>{peso(order.total_amount)}</strong></p>
      </div>

      <div className="pb__ways">
        <div className="pb__qr">
          {qr.state === 'ready' ? (
            <a href={qr.url} target="_blank" rel="noreferrer" className="pb__qr-img" aria-label={`Open ${farmName}'s GCash QR code in full size`}>
              <img src={qr.url} alt={`GCash QR code of ${farmName}`} />
            </a>
          ) : (
            <div className="pb__qr-none">
              {qr.state === 'loading' ? 'Loading QR code…' : qr.state === 'error' ? 'The QR code could not be loaded. Use the GCash number instead.' : `${farmName} has not uploaded a GCash QR code yet. Use the GCash number instead.`}
            </div>
          )}
          {qr.state === 'ready' && <p className="pb__caption">Scan with the GCash app</p>}
        </div>

        <div className="pb__number">
          <p className="pb__label">{farmer?.gcash_number ? 'GCash number' : 'GCash / contact number'}</p>
          {number ? (
            <div className="pb__copy">
              <strong className="pb__digits">{number}</strong>
              <button type="button" className="cf-btn cf-btn--ghost pb__copy-btn" onClick={copy} aria-live="polite">
                {copied ? '✓ Copied' : 'Copy number'}
              </button>
            </div>
          ) : (
            <p className="cf-hint">{farmName} has not added a GCash number. They will message you their number.</p>
          )}
          {farmer?.gcash_name && <p className="pb__name">Account name: <strong>{farmer.gcash_name}</strong></p>}
          <ol className="pb__steps">
            <li>Scan the QR code, or paste the number in GCash “Send Money”.</li>
            <li>Send exactly <strong>{peso(order.total_amount)}</strong>{farmer?.gcash_name ? ` and check that the name is ${farmer.gcash_name}` : ''}.</li>
            <li>Type the reference number from your GCash receipt below.</li>
          </ol>
        </div>
      </div>

      {state === 'rejected' && (
        <div className="pb__rejected" role="alert">
          <span className="pay pay--rejected">Not verified</span>
          <p>
            <strong>{farmName} could not verify your payment</strong>
            {order.payment_rejected_at ? ` (${formatDateTime(order.payment_rejected_at)})` : ''}: {order.payment_reject_reason}
          </p>
          <p className="cf-hint">Check the amount, the number you sent to and the reference in your GCash app, then send the correct details below. If you are sure it was sent, contact the farm.</p>
        </div>
      )}
      {state === 'verify' && !editing ? (
        <Submitted order={order} onEdit={() => setEditing(true)} />
      ) : (
        <SubmitForm order={order} buyerId={profile?.user_id} onDone={() => { setEditing(false); onChanged?.() }} onCancel={state === 'verify' ? () => setEditing(false) : null} />
      )}
      <p className="cf-hint pb__note">eFarm records your payment details; the farmer checks them in their GCash app and then marks the order as paid. You’ll get an e-receipt by email after that.</p>
    </section>
  )
}

function Submitted({ order, onEdit }) {
  const [receiptUrl, setReceiptUrl] = useState('')
  useEffect(() => {
    if (!order.receipt_path) return
    signedUrl(RECEIPT_BUCKET, order.receipt_path).then(setReceiptUrl).catch(() => setReceiptUrl(''))
  }, [order.receipt_path])
  return (
    <div className="pb__sent" role="status">
      <span className="pay pay--verify">For verification</span>
      <p>
        <strong>Payment details sent.</strong> Reference <strong className="pb__ref">{order.gcash_reference}</strong>
        {order.payment_submitted_at ? ` · ${formatDateTime(order.payment_submitted_at)}` : ''}.
        The farmer will verify it and mark your order as paid.
      </p>
      {order.receipt_path && (
        <p className="pb__receipt-line">
          {receiptUrl ? <a href={receiptUrl} target="_blank" rel="noreferrer"><img src={receiptUrl} alt="Your GCash receipt" className="pb__thumb" /> View receipt photo</a> : 'Receipt photo attached'}
        </p>
      )}
      <button type="button" className="cf-link pb__edit" onClick={onEdit}>Wrong reference? Edit details</button>
    </div>
  )
}

function SubmitForm({ order, buyerId, onDone, onCancel }) {
  const [reference, setReference] = useState(order.gcash_reference || '')
  const [file, setFile] = useState(null)          // a NEW photo chosen now
  const [keepOld, setKeepOld] = useState(Boolean(order.receipt_path))
  const [preview, setPreview] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const id = order.order_id

  useEffect(() => {
    if (!file) {
      setPreview('')
      return undefined
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  async function pick(event) {
    const chosen = event.target.files[0]
    event.target.value = ''
    if (!chosen) return
    setPreparing(true)
    setErrors((e) => ({ ...e, receipt: '' }))
    try {
      setFile(await prepareReceipt(chosen))
      setKeepOld(false)
    } catch (err) {
      setErrors((e) => ({ ...e, receipt: err.message }))
    }
    setPreparing(false)
  }

  async function submit(event) {
    event.preventDefault()
    const refError = checkReference(reference)
    setErrors((e) => ({ ...e, reference: refError }))
    if (refError) {
      document.getElementById(`pay-ref-${id}`)?.focus()
      return
    }
    setBusy(true)
    let newPath = null
    try {
      if (file) newPath = await uploadReceipt(buyerId, id, file)
      const path = newPath || (keepOld ? order.receipt_path : null)
      await submitPayment(id, reference.trim(), path)
      // the replaced (or removed) old photo is no longer needed
      if (order.receipt_path && order.receipt_path !== path) await removeFile(RECEIPT_BUCKET, order.receipt_path).catch(() => {})
      setBusy(false)
      setDone(true)
      setFile(null)
      onDone()
    } catch (err) {
      if (newPath) await removeFile(RECEIPT_BUCKET, newPath).catch(() => {})
      setBusy(false)
      setErrors((e) => ({ ...e, form: err.message }))
    }
  }

  return (
    <form className="pb__form" onSubmit={submit} noValidate aria-label="Send your payment details">
      <h4>Send your payment details</h4>
      <div className="pb__fields">
        <div className="cf-field">
          <label htmlFor={`pay-ref-${id}`}>GCash Reference Number <span className="cf-req" aria-hidden="true">*</span></label>
          <input id={`pay-ref-${id}`} value={reference} onChange={(e) => { setReference(e.target.value); setErrors((x) => ({ ...x, reference: '' })) }}
            placeholder="e.g. 5012345678901" inputMode="text" autoComplete="off" maxLength={30}
            aria-invalid={Boolean(errors.reference)} aria-describedby={errors.reference ? `pay-ref-${id}-error` : `pay-ref-${id}-hint`} />
          {errors.reference ? <p className="cf-error" id={`pay-ref-${id}-error`}>{errors.reference}</p>
            : <p className="cf-hint" id={`pay-ref-${id}-hint`}>Found at the bottom of your GCash receipt (“Ref No.”).</p>}
        </div>

        <div className="cf-field pb__upload">
          <span className="pb__upload-label">Upload Payment Receipt <span className="cf-opt">(optional)</span></span>
          {preview || (keepOld && order.receipt_path) ? (
            <div className="pb__chosen">
              {preview ? <img src={preview} alt="Receipt photo preview" className="pb__thumb pb__thumb--big" /> : <span className="pb__thumb pb__thumb--big pb__thumb--saved">Saved photo</span>}
              <div className="pb__chosen-actions">
                <label className="cf-link pb__file-link">
                  Replace
                  <input type="file" accept="image/jpeg,image/png" onChange={pick} disabled={preparing} />
                </label>
                <button type="button" className="cf-link pb__remove" onClick={() => { setFile(null); setKeepOld(false) }}>Remove</button>
              </div>
            </div>
          ) : (
            <label className="pb__drop">
              <input type="file" accept="image/jpeg,image/png" onChange={pick} disabled={preparing} aria-label="Upload payment receipt photo" />
              <span>{preparing ? 'Preparing photo…' : 'Choose a screenshot or photo'}</span>
              <small>JPG or PNG · up to 5 MB</small>
            </label>
          )}
          {errors.receipt && <p className="cf-error">{errors.receipt}</p>}
        </div>
      </div>
      {errors.form && <p className="cf-note cf-note--error" role="alert">{errors.form}</p>}
      {done && <p className="cf-note cf-note--ok" role="status">Payment details sent. The farmer will verify your payment.</p>}
      <div className="pb__actions">
        {onCancel && <button type="button" className="cf-btn cf-btn--ghost" onClick={onCancel} disabled={busy}>Cancel</button>}
        <button type="submit" className="cf-btn cf-btn--primary" disabled={busy || preparing}>{busy ? 'Sending…' : 'Submit Payment Details'}</button>
      </div>
    </form>
  )
}
