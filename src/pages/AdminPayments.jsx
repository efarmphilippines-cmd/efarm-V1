import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages } from '../components/admin/AdminUi'
import { CardIcon, SearchIcon, PesoIcon, ClockIcon, CartIcon, DownloadIcon } from '../components/admin/AdminIcons'
import ConfirmDialog from '../components/ConfirmDialog'
import { setPaymentStatus, orderNumber, formatDateTime } from '../lib/orders'
import { sendReceipt, signedUrl, rejectPayment, checkRejectReason, RECEIPT_BUCKET } from '../lib/payments'
import { PaymentHistory } from '../components/PaymentReview'
import '../components/PaymentBox.css'
import { toCsv, downloadText, todayManila, shortDate } from '../lib/adminReports'
import { peso } from '../lib/pricing'

// Payments (admins only): the payment side of every order — nothing here is invented.
// eFarm RECORDS payments; it does not process them. A payment is "Paid" only after the farmer
// (or an admin helping them) marked it so with the existing set_payment_status() database function.
// "To check" = GCash orders where the buyer sent a reference that is not yet marked as paid.
// "Review payment" opens a verification panel at the top: receipt preview (enlargeable), the payment facts,
// and the two actions (Confirm payment / Not verified) — visible without scrolling. Confirming asks the admin
// to tick that they checked the money arrived; the database refuses a second confirmation (SQL 18) and
// records who verified it and when (SQL 12).
const TABS = [
  { key: 'check', label: 'GCash to check', test: (o) => o.payment_method === 'GCash' && o.gcash_reference && !o.payment_rejected_at && o.payment_status === 'Unpaid' && o.order_status !== 'Cancelled' },
  { key: 'rejected', label: 'Not verified', test: (o) => o.payment_method === 'GCash' && o.payment_rejected_at && o.payment_status === 'Unpaid' && o.order_status !== 'Cancelled' },
  { key: 'unpaid', label: 'Unpaid', test: (o) => o.payment_status === 'Unpaid' && o.order_status !== 'Cancelled' },
  { key: 'paid', label: 'Paid (history)', test: (o) => o.payment_status === 'Paid' && o.order_status !== 'Cancelled' },
  { key: 'all', label: 'All', test: () => true },
]

export default function AdminPayments() {
  const { data, reload } = useAdminData()
  const [params, setParams] = useSearchParams()
  const reviewId = Number(params.get('review')) || null
  const [tab, setTab] = useState(TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'check')
  const [method, setMethod] = useState('all')
  const [search, setSearch] = useState('')
  const [asking, setAsking] = useState(null) // { order, to: 'Paid' | 'Unpaid' }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)

  const { orders, people } = data
  const live = orders.filter((o) => o.order_status !== 'Cancelled')
  const sum = (list) => list.reduce((s, o) => s + Number(o.total_amount), 0)
  const paid = live.filter((o) => o.payment_status === 'Paid')
  const unpaid = live.filter((o) => o.payment_status === 'Unpaid')
  const toCheck = orders.filter(TABS[0].test)
  const codToCollect = unpaid.filter((o) => o.payment_method === 'COD' && (o.order_status === 'Confirmed' || o.order_status === 'Ready'))

  const words = search.trim().toLowerCase()
  const current = TABS.find((t) => t.key === tab)
  const rows = orders
    .filter(current.test)
    .filter((o) => method === 'all' || o.payment_method === method)
    .filter((o) => !words || [orderNumber(o.order_id), o.gcash_reference, o.contact_name, people[o.buyer_id]?.full_name, people[o.farmer_id]?.farm_name, people[o.farmer_id]?.full_name]
      .some((v) => (v || '').toLowerCase().includes(words)))
    .sort(tab === 'paid' ? (a, b) => new Date(b.paid_at || b.order_date) - new Date(a.paid_at || a.order_date) : () => 0)
  const pager = usePages(rows, 10, [tab, method, search].join('|'))

  const reviewing = reviewId ? orders.find((o) => o.order_id === reviewId) : null
  const openReview = (o) => { setNotice(null); setParams(new URLSearchParams({ review: String(o.order_id) })); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }
  const queue = toCheck.filter((o) => o.order_id !== reviewId)

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await setPaymentStatus(asking.order.order_id, asking.to)
      let text = `${orderNumber(asking.order.order_id)} is now ${asking.to}.`
      if (asking.to === 'Paid') {
        const mail = await sendReceipt(asking.order.order_id)
        text += mail.status === 'sent' ? ' The e-receipt was emailed to the buyer.' : mail.status === 'already' ? '' : ` The e-receipt was not emailed yet${mail.message ? `: ${mail.message}` : ''}.`
      }
      setNotice({ type: 'ok', text })
      setAsking(null)
      await reload().catch(() => {})
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  function exportCsv() {
    const header = ['Order', 'Order date', 'Buyer', 'Farm', 'Method', 'GCash reference', 'Amount (PHP)', 'Payment', 'Marked paid at', 'Order status']
    downloadText(`efarm-payments-${todayManila()}.csv`, toCsv(header, rows.map((o) => [
      orderNumber(o.order_id), shortDate(o.order_date), o.contact_name || people[o.buyer_id]?.full_name || '', people[o.farmer_id]?.farm_name || people[o.farmer_id]?.full_name || '',
      o.payment_method === 'COD' ? 'Cash' : 'GCash', o.gcash_reference ?? '', Number(o.total_amount).toFixed(2), o.payment_status, o.paid_at ? formatDateTime(o.paid_at) : '', o.order_status,
    ])))
  }

  return (
    <div className="admin-page">
      <PageHead title="Payments" subtitle="Payment status of every order. eFarm records payments; the money goes directly from the buyer to the farmer." />
      {notice && reviewing == null && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}
      {reviewing && (
        <ReviewPanel order={reviewing} people={people} next={queue[0]} notice={notice}
          onClose={() => setParams(new URLSearchParams())}
          onNext={() => queue[0] && openReview(queue[0])}
          onDone={async (text) => { setNotice({ type: 'ok', text }); await reload().catch(() => {}) }} />
      )}

      <div className="admin-stats admin-stats--compact">
        <Stat icon={PesoIcon} tone="green" label="Marked as paid" value={peso(sum(paid))} note={`${paid.length} ${paid.length === 1 ? 'order' : 'orders'}`} onClick={() => setTab('paid')} />
        <Stat icon={ClockIcon} tone="peach" label="Unpaid (not cancelled)" value={peso(sum(unpaid))} note={`${unpaid.length} ${unpaid.length === 1 ? 'order' : 'orders'}`} onClick={() => setTab('unpaid')} />
        <Stat icon={CardIcon} tone="yellow" label="GCash references to check" value={toCheck.length} note="Buyer sent a reference" onClick={() => setTab('check')} />
        <Stat icon={CartIcon} tone="mint" label="Cash to collect" value={codToCollect.length} note="Confirmed cash orders, unpaid" onClick={() => setTab('unpaid')} />
      </div>

      <Panel title="Payment records" icon={CardIcon}
        action={<button type="button" className="admin-btn admin-btn--outline" onClick={exportCsv} disabled={rows.length === 0}><DownloadIcon size={15} /> Export</button>}>
        <div className="admin-tabs" role="tablist" aria-label="Payment view">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.key)}>
              {t.label} ({orders.filter(t.test).length})
            </button>
          ))}
        </div>
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order, buyer, farm or reference..." aria-label="Search payments" />
          </label>
          <label className="admin-input">
            <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method">
              <option value="all">All methods</option>
              <option value="COD">Cash</option>
              <option value="GCash">GCash</option>
            </select>
          </label>
        </div>
        {rows.length === 0 ? <p className="admin-empty">{tab === 'check' ? 'No GCash references are waiting to be checked.' : 'No payments match.'}</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Order</th><th>Buyer</th><th>Farm</th><th>Method</th><th>Reference</th><th>Amount</th><th>Payment</th><th>{tab === 'paid' ? 'Marked paid' : 'Order date'}</th><th>Actions</th></tr></thead>
              <tbody>
                {pager.shown.map((o) => {
                  const farm = people[o.farmer_id]
                  return (
                    <tr key={o.order_id}>
                      <td><Link to={`/admin/orders?open=${o.order_id}`} className="admin-link">{orderNumber(o.order_id)}</Link><span className="admin-cell-sub"><Pill value={o.order_status} /></span></td>
                      <td>{o.contact_name || people[o.buyer_id]?.full_name || 'Buyer'}</td>
                      <td>{farm?.farm_name || farm?.full_name || 'Farm'}</td>
                      <td>{o.payment_method === 'COD' ? (o.delivery_option === 'Pickup' ? 'Cash on pickup' : 'Cash on delivery') : 'GCash'}</td>
                      <td className="admin-mono">
                        {o.payment_method === 'GCash' ? (o.gcash_reference || <span className="admin-muted">Not sent</span>) : '—'}
                        {o.payment_submitted_at && <span className="admin-cell-sub admin-muted">Sent {formatDateTime(o.payment_submitted_at)}</span>}
                        {o.payment_rejected_at && o.payment_status === 'Unpaid' && <span className="admin-cell-sub admin-danger-text">Not verified: {o.payment_reject_reason}</span>}
                        {o.receipt_path && (
                          <button type="button" className="admin-link admin-cell-sub" onClick={async () => { const url = await signedUrl(RECEIPT_BUCKET, o.receipt_path).catch(() => ''); if (url) window.open(url, '_blank', 'noopener') }}>
                            Receipt photo ↗
                          </button>
                        )}
                      </td>
                      <td>{peso(o.total_amount)}</td>
                      <td><Pill value={o.payment_status} /></td>
                      <td>{tab === 'paid' ? (o.paid_at ? <>{formatDateTime(o.paid_at)}{o.payment_verified_by && <span className="admin-cell-sub">by {o.payment_verified_by === o.farmer_id ? 'the farmer' : people[o.payment_verified_by]?.full_name || 'an admin'}</span>}</> : <span className="admin-muted">Time not recorded</span>) : shortDate(o.order_date)}</td>
                      <td>
                        {o.order_status !== 'Cancelled' && o.payment_status === 'Unpaid' && o.payment_method === 'GCash' && o.gcash_reference ? (
                          <button type="button" className={`admin-btn admin-btn--small ${reviewId === o.order_id ? 'admin-btn--outline' : 'admin-btn--green'}`} onClick={() => openReview(o)}>Review payment</button>
                        ) : o.order_status === 'Cancelled' ? <span className="admin-muted">Cancelled</span> : o.payment_status === 'Unpaid' ? (
                          <button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={() => { setError(''); setAsking({ order: o, to: 'Paid' }) }}>Mark as paid</button>
                        ) : (
                          <button type="button" className="admin-link" onClick={() => { setError(''); setAsking({ order: o, to: 'Unpaid' }) }}>Undo paid</button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="payments" />
        <p className="admin-note">Only mark a payment as paid after the farmer confirms receiving it (cash in hand, or the GCash reference seen in their GCash app). The buyer and the farmer are notified.</p>
      </Panel>

      <ConfirmDialog open={Boolean(asking)} busy={busy} error={error}
        title={asking?.to === 'Paid' ? 'Mark this payment as paid?' : 'Change the payment back to Unpaid?'}
        text={asking ? (asking.to === 'Paid'
          ? `${orderNumber(asking.order.order_id)} · ${peso(asking.order.total_amount)}${asking.order.gcash_reference ? ` · GCash ref ${asking.order.gcash_reference}` : ''}. Only continue if the farmer confirmed receiving it.`
          : `${orderNumber(asking.order.order_id)} will show as Unpaid again. Use this only if it was marked paid by mistake.`) : ''}
        confirmLabel={asking?.to === 'Paid' ? 'Yes, mark as paid' : 'Yes, change to Unpaid'} busyLabel="Saving…"
        onConfirm={confirm} onCancel={() => !busy && setAsking(null)} />
    </div>
  )
}

// Verification panel: everything needed to decide, with the actions in view.
function ReviewPanel({ order, people, next, notice, onClose, onNext, onDone }) {
  const [url, setUrl] = useState('')
  const [zoom, setZoom] = useState(false)
  const [asking, setAsking] = useState(false)
  const [checked, setChecked] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const buyer = order.contact_name || people[order.buyer_id]?.full_name || 'Buyer'
  const farm = people[order.farmer_id]?.farm_name || people[order.farmer_id]?.full_name || 'Farm'
  const paid = order.payment_status === 'Paid'
  const canReject = !paid && order.order_status !== 'Cancelled' && order.payment_method === 'GCash' && order.gcash_reference && !order.payment_rejected_at

  useEffect(() => {
    let live = true
    setUrl(''); setAsking(false); setChecked(false); setRejecting(false); setReason(''); setError('')
    if (order.receipt_path) signedUrl(RECEIPT_BUCKET, order.receipt_path).then((u) => live && setUrl(u)).catch(() => {})
    return () => { live = false }
  }, [order.order_id, order.receipt_path])
  useEffect(() => {
    if (!zoom) return undefined
    const close = (e) => e.key === 'Escape' && setZoom(false)
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [zoom])

  async function markPaid() {
    setBusy(true); setError('')
    try {
      await setPaymentStatus(order.order_id, 'Paid')
      const mail = await sendReceipt(order.order_id)
      setAsking(false)
      await onDone(`${orderNumber(order.order_id)} is now Paid (verified by you). ${mail.status === 'sent' ? 'The e-receipt was emailed to the buyer.' : mail.status === 'already' ? '' : `The e-receipt was not emailed yet${mail.message ? `: ${mail.message}` : ''}.`}`)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  async function reject() {
    const problem = checkRejectReason(reason)
    if (problem) return setError(problem)
    setBusy(true); setError('')
    try {
      await rejectPayment(order.order_id, reason)
      setRejecting(false)
      await onDone(`${orderNumber(order.order_id)} was marked as not verified. The buyer was asked to check and send the details again.`)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
    return undefined
  }

  return (
    <section className="admin-panel apv" aria-labelledby="apv-title">
      <div className="apv__head">
        <div>
          <p className="afb__kicker">Payment verification</p>
          <h2 id="apv-title" className="afb__title">{orderNumber(order.order_id)} · {peso(order.total_amount)}</h2>
        </div>
        <div className="apv__head-actions">
          {next && <button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={onNext}>Next to check: {orderNumber(next.order_id)} ›</button>}
          <button type="button" className="admin-link" onClick={onClose}>Close ×</button>
        </div>
      </div>
      {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}
      <div className="apv__grid">
        <div className="apv__proof">
          <h3>Proof of payment</h3>
          {order.receipt_path ? (
            url ? (
              <button type="button" className="apv__img" onClick={() => setZoom(true)} aria-label="Enlarge the receipt photo">
                <img src={url} alt={`Receipt photo for ${orderNumber(order.order_id)}`} />
                <span>Click to enlarge</span>
              </button>
            ) : <p className="admin-muted apv__none">Loading receipt…</p>
          ) : (
            <p className="apv__none">No receipt photo was uploaded. The buyer submitted a reference number only, so check the reference in the farmer’s GCash history.</p>
          )}
          {url && <a href={url} target="_blank" rel="noreferrer" className="admin-link apv__open">Open in a new tab ↗</a>}
        </div>
        <dl className="apv__facts">
          <div><dt>Order</dt><dd><Link to={`/admin/orders?open=${order.order_id}`} className="admin-link">{orderNumber(order.order_id)}</Link> <Pill value={order.order_status} /></dd></div>
          <div><dt>Buyer</dt><dd>{buyer}</dd></div>
          <div><dt>Farmer</dt><dd>{farm}</dd></div>
          <div><dt>Total amount</dt><dd className="apv__amount">{peso(order.total_amount)}</dd></div>
          <div><dt>Payment method</dt><dd>{order.payment_method === 'COD' ? 'Cash' : 'GCash'}</dd></div>
          <div><dt>Reference number</dt><dd className="admin-mono apv__ref">{order.gcash_reference || '—'}</dd></div>
          <div><dt>Submitted</dt><dd>{order.payment_submitted_at ? formatDateTime(order.payment_submitted_at) : '—'}</dd></div>
          <div><dt>Payment status</dt><dd>{paid ? <Pill value="Paid" /> : order.payment_rejected_at ? <span className="admin-danger-text">Not verified: {order.payment_reject_reason}</span> : <span className="apv__pending">For verification</span>}</dd></div>
          {paid && order.paid_at && <div><dt>Verified</dt><dd>{formatDateTime(order.paid_at)}{order.payment_verified_by && <span className="admin-cell-sub">by {order.payment_verified_by === order.farmer_id ? 'the farmer' : people[order.payment_verified_by]?.full_name || 'an admin'}</span>}</dd></div>}
        </dl>
        <div className="apv__actions">
          <h3>Payment actions</h3>
          {paid ? (
            <p className="arv-state">This payment is already confirmed. It cannot be confirmed twice.</p>
          ) : (
            <>
              <button type="button" className="admin-btn admin-btn--green apv__confirm" disabled={busy || order.order_status === 'Cancelled'} onClick={() => { setError(''); setChecked(false); setAsking(true) }}>Confirm payment (Mark as paid)</button>
              {canReject && !rejecting && <button type="button" className="admin-btn admin-btn--outline apv__reject" disabled={busy} onClick={() => { setError(''); setRejecting(true) }}>Payment not found · Not verified</button>}
              {rejecting && (
                <div className="apv__rejectbox">
                  <label className="afb__label" htmlFor="apv-reason">What should the buyer check?</label>
                  <textarea id="apv-reason" className="afb__textarea" rows={3} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setError('') }} placeholder="e.g. No payment with this reference arrived in the farmer's GCash" />
                  <div className="apv__row">
                    <button type="button" className="admin-btn admin-btn--danger admin-btn--small" disabled={busy} onClick={reject}>{busy ? 'Saving…' : 'Mark as not verified'}</button>
                    <button type="button" className="admin-link" onClick={() => setRejecting(false)}>Go back</button>
                  </div>
                </div>
              )}
              <p className="admin-muted apv__help">Confirm only after the farmer saw {peso(order.total_amount)} with this reference in their GCash app. Your name and the time are recorded; the buyer and the farmer are notified.</p>
            </>
          )}
          {error && !asking && <p className="admin-danger-text" role="alert">{error}</p>}
        </div>
      </div>
      <PaymentHistory order={order} viewer="admin" />

      <ConfirmDialog open={asking} busy={busy} error={error} title="Confirm this payment?"
        text={`${orderNumber(order.order_id)} · ${peso(order.total_amount)} · GCash ref ${order.gcash_reference || '—'}`}
        confirmLabel="Yes, mark as paid" busyLabel="Saving…" confirmDisabled={!checked}
        onConfirm={markPaid} onCancel={() => !busy && setAsking(false)}>
        <label className="apv__check">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <span>I checked that {peso(order.total_amount)} with reference {order.gcash_reference || '—'} arrived in the farmer’s GCash (or the farmer confirmed it).</span>
        </label>
      </ConfirmDialog>
      {zoom && url && (
        <div className="apv-zoom" role="dialog" aria-modal="true" aria-label="Receipt photo" onClick={() => setZoom(false)}>
          <img src={url} alt={`Receipt photo for ${orderNumber(order.order_id)}`} />
          <button type="button" className="apv-zoom__x" onClick={() => setZoom(false)} aria-label="Close">×</button>
        </div>
      )}
    </section>
  )
}

function Stat({ icon: Icon, tone, label, value, note, onClick }) {
  return (
    <button type="button" className={`admin-stat admin-stat--${tone} admin-stat--button`} onClick={onClick}>
      <span className="admin-stat__icon"><Icon size={17} /></span>
      <div>
        <p className="admin-stat__label">{label}</p>
        <p className="admin-stat__value">{value}</p>
        <p className="admin-trend">{note}</p>
      </div>
    </button>
  )
}
