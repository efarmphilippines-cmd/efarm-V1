import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { fetchRefunds, refundNumber, fetchRefundDetails, refundPhotoLink, REASON_LABEL, STATUS_TONE, STATUS_NOTE, ACTOR, REFUND_STATUSES } from '../lib/refunds'
import { formatDateTime } from '../lib/orders'
import { peso } from '../lib/pricing'
import './RefundBits.css'

export function RefundStatus({ status }) {
  return <span className={`rf-status rf-status--${STATUS_TONE[status] || 'gray'}`}>{status}</span>
}

// Progress dots: Submitted → Under review → Decision → Resolved (rejected requests stop at the decision)
export function RefundSteps({ status }) {
  const steps = [
    { key: 'sent', label: 'Submitted', done: true },
    { key: 'review', label: 'Under review', done: status !== 'Submitted' },
    { key: 'decision', label: status === 'Rejected' ? 'Rejected' : 'Approved', done: ['Approved', 'Rejected', 'Resolved'].includes(status), bad: status === 'Rejected' },
    status !== 'Rejected' && { key: 'done', label: 'Resolved', done: status === 'Resolved' },
  ].filter(Boolean)
  return (
    <ol className="rf-steps" aria-label={`Refund request status: ${status}`}>
      {steps.map((s) => <li key={s.key} className={s.bad ? 'is-bad' : s.done ? 'is-done' : ''}><span aria-hidden="true" />{s.label}</li>)}
    </ol>
  )
}

// The full request: products, explanation, photos (buyer + admin only), responses, settlement, history.
// viewer: 'buyer' | 'farmer' | 'admin'
export function RefundDetail({ refund, order, viewer, reloadKey = 0 }) {
  const [details, setDetails] = useState(null)
  const [links, setLinks] = useState([])
  const showPhotos = viewer !== 'farmer'

  useEffect(() => {
    let live = true
    fetchRefundDetails(refund.refund_id).then((d) => live && setDetails(d)).catch(() => live && setDetails({ items: [], events: [] }))
    if (showPhotos && refund.attachments.length) Promise.all(refund.attachments.map((p) => refundPhotoLink(p).catch(() => ''))).then((l) => live && setLinks(l))
    return () => { live = false }
  }, [refund.refund_id, refund.attachments, refund.updated_at, showPhotos, reloadKey])

  const lineOf = (id) => order?.order_items?.find((i) => i.order_item_id === id)
  return (
    <div className="rf-detail">
      <p className="rf-detail__note">{viewer === 'buyer' ? STATUS_NOTE[refund.status] : viewer === 'farmer' && refund.status === 'Awaiting Farmer Response' ? 'eFarm is waiting for your response.' : ''}</p>
      <RefundSteps status={refund.status} />
      <section className="rf-block">
        <h3>Reason</h3>
        <p>{REASON_LABEL[refund.reason] ?? refund.reason}</p>
      </section>
      <section className="rf-block">
        <h3>Products not received</h3>
        {!details ? <p className="cf-hint">Loading…</p> : (
          <table className="rf-items">
            <thead><tr><th>Product</th><th>Ordered</th><th>Missing</th><th>Value</th></tr></thead>
            <tbody>
              {details.items.map((it) => {
                const line = lineOf(it.order_item_id)
                return (
                  <tr key={it.order_item_id}>
                    <td>{line?.products?.product_name ?? 'Product'}</td>
                    <td>{line ? `${line.quantity} ${line.products?.unit ?? ''}` : '—'}</td>
                    <td><strong>{it.quantity_missing}</strong></td>
                    <td>{line ? peso(it.quantity_missing * Number(line.unit_price)) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot><tr><td colSpan={3}>Amount asked (at the prices when ordered)</td><td>{peso(refund.amount_requested)}</td></tr></tfoot>
          </table>
        )}
      </section>
      <section className="rf-block">
        <h3>{viewer === 'buyer' ? 'What you told us' : 'Buyer’s explanation'}</h3>
        <p className="rf-text">{refund.description}</p>
        {showPhotos && links.length > 0 && (
          <div className="rf-photos">{links.map((u, i) => u && <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Photo ${i + 1} attached by the buyer`} /></a>)}</div>
        )}
        {!showPhotos && refund.attachments.length > 0 && <p className="cf-hint">The buyer attached {refund.attachments.length} photo{refund.attachments.length > 1 ? 's' : ''}. eFarm reviews them.</p>}
      </section>
      {refund.farmer_response && (
        <section className="rf-block rf-block--farmer">
          <h3>{viewer === 'farmer' ? 'Your response' : 'Farmer’s response'} <span>{formatDateTime(refund.farmer_responded_at)}</span></h3>
          <p className="rf-text">{refund.farmer_response}</p>
        </section>
      )}
      {refund.admin_message && (
        <section className="rf-block rf-block--efarm">
          <h3>Message from eFarm</h3>
          <p className="rf-text">{refund.admin_message}</p>
          {refund.status === 'Resolved' && refund.refund_amount > 0 && (
            <p className="rf-settled">Refunded {peso(refund.refund_amount)} · reference <span className="rf-mono">{refund.refund_reference}</span></p>
          )}
        </section>
      )}
      {details && details.events.length > 0 && (
        <details className="rf-history">
          <summary>History ({details.events.length})</summary>
          <ol>
            {details.events.map((e) => (
              <li key={e.event_id}>
                <span className="rf-history__who">{ACTOR[e.actor_role]}</span>
                <span className="rf-history__when">{formatDateTime(e.created_at)}</span>
                {e.status && <span className="rf-history__status">→ {e.status}</span>}
                {e.message && <p>{e.message}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  )
}

// A line on an order page when the order has refund requests (farmer: link to respond; admin: link to decide)
export function OrderRefundNote({ orderId, viewer }) {
  const [list, setList] = useState([])
  useEffect(() => {
    let live = true
    fetchRefunds().then((rows) => live && setList(rows.filter((r) => r.order_id === orderId))).catch(() => {})
    return () => { live = false }
  }, [orderId])
  if (!list.length) return null
  const r = list[0]
  const to = viewer === 'admin' ? `/admin/refunds?open=${r.refund_id}` : `/farmer/refunds?open=${r.refund_id}`
  return (
    <p className="cf-note rf-order-note" role="status">
      <span>Refund request <strong>{refundNumber(r.refund_id)}</strong> for this order</span> <RefundStatus status={r.status} />
      <Link to={to}>{viewer === 'farmer' && !r.farmer_response && ['Submitted', 'Under Review', 'Awaiting Farmer Response'].includes(r.status) ? 'Respond ›' : 'View ›'}</Link>
    </p>
  )
}

export { REFUND_STATUSES }
