import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pager, usePages } from '../components/admin/AdminUi'
import { RefundIcon, SearchIcon } from '../components/admin/AdminIcons'
import { RefundStatus, RefundDetail } from '../components/RefundBits'
import { orderNumber, formatDateTime, STATUS_TEXT } from '../lib/orders'
import { peso } from '../lib/pricing'
import { fetchRefunds, adminUpdateRefund, refundNumber, isOpenRefund } from '../lib/refunds'

// Refund Requests (admins) — /admin/refunds
// Review the buyer's explanation and photos and the farmer's response, then record a decision.
// Nothing happens automatically: "Resolved" is only for a request that was actually settled,
// and the refunded amount + reference are recorded by the admin. Orders and payments are not changed.
const TABS = [
  { key: 'open', label: 'Needs attention', test: (r) => ['Submitted', 'Under Review', 'Awaiting Farmer Response'].includes(r.status) },
  { key: 'approved', label: 'Approved · to settle', test: (r) => r.status === 'Approved' },
  { key: 'closed', label: 'Closed', test: (r) => ['Rejected', 'Resolved'].includes(r.status) },
  { key: 'all', label: 'All', test: () => true },
]
const NEXT = {
  Submitted: ['Under Review', 'Awaiting Farmer Response', 'Approved', 'Rejected'],
  'Under Review': ['Awaiting Farmer Response', 'Approved', 'Rejected', 'Resolved'],
  'Awaiting Farmer Response': ['Under Review', 'Approved', 'Rejected', 'Resolved'],
  Approved: ['Resolved'],
}

export default function AdminRefunds() {
  const { data } = useAdminData()
  const [params, setParams] = useSearchParams()
  const [refunds, setRefunds] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'open')
  const [search, setSearch] = useState('')
  const openId = Number(params.get('open')) || null
  const notice = params.get('notice')

  const load = useCallback(() => fetchRefunds().then(setRefunds).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const person = (id) => data.profiles.find((p) => p.user_id === id) || data.people?.[id]
  const nameOf = (id) => person(id)?.full_name || 'Deleted account'
  const farmOf = (id) => person(id)?.farm_name || person(id)?.full_name || '—'
  const words = search.trim().toLowerCase()
  const rows = (refunds || [])
    .filter(TABS.find((t) => t.key === tab).test)
    .filter((r) => !words || [refundNumber(r.refund_id), orderNumber(r.order_id), nameOf(r.buyer_id), farmOf(r.farmer_id), r.description].some((v) => (v || '').toLowerCase().includes(words)))
  const pager = usePages(rows, 10, [tab, search].join('|'))
  const opened = openId && refunds ? refunds.find((r) => r.refund_id === openId) : null
  const order = opened ? data.orders.find((o) => o.order_id === opened.order_id) : null

  return (
    <div className="admin-page">
      <PageHead title="Refund Requests" subtitle="Buyers who did not receive some or all products. Review the evidence and the farmer’s response, then record the decision." />
      {notice && <p className="admin-notice admin-notice--ok" role="status">{notice}</p>}
      {error && <p className="admin-notice admin-notice--error">Could not load refund requests: {error}</p>}
      {opened && (
        <section className="admin-panel arf" aria-labelledby="arf-title">
          <div className="av-review__head">
            <div>
              <p className="afb__kicker">{refundNumber(opened.refund_id)} · submitted {formatDateTime(opened.created_at)}</p>
              <h2 id="arf-title" className="afb__title">Order {orderNumber(opened.order_id)} · {peso(opened.amount_requested)} asked <RefundStatus status={opened.status} /></h2>
            </div>
            <button type="button" className="admin-link" onClick={() => setParams(new URLSearchParams({ tab }))}>Close ×</button>
          </div>
          <div className="arf__grid">
            <div className="arf__main">
              <dl className="av-facts">
                <div><dt>Buyer</dt><dd>{nameOf(opened.buyer_id)}{person(opened.buyer_id)?.email && <span className="admin-cell-sub">{person(opened.buyer_id).email}</span>}</dd></div>
                <div><dt>Farmer</dt><dd>{farmOf(opened.farmer_id)}</dd></div>
                <div><dt>Order</dt><dd><Link to={`/admin/orders?open=${opened.order_id}`} className="admin-link">{orderNumber(opened.order_id)}</Link>{order && <span className="admin-cell-sub">{STATUS_TEXT[order.order_status] ?? order.order_status} · payment {order.payment_status} · total {peso(order.total_amount)}</span>}</dd></div>
              </dl>
              <RefundDetail refund={opened} order={order} viewer="admin" />
            </div>
            <Decide refund={opened} order={order} onSaved={async (text) => { await load(); setParams(new URLSearchParams({ tab, open: String(opened.refund_id), notice: text })) }} />
          </div>
        </section>
      )}
      <Panel title="Requests" icon={RefundIcon}>
        <div className="admin-tabs" role="tablist" aria-label="Refund request status">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.key)}>
              {t.label} ({(refunds || []).filter(t.test).length})
            </button>
          ))}
        </div>
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search request, order, buyer, farm or words..." aria-label="Search refund requests" />
          </label>
        </div>
        {!refunds ? <p className="admin-empty">Loading…</p> : rows.length === 0 ? <p className="admin-empty">No refund requests here.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Request</th><th>Order</th><th>Buyer</th><th>Farm</th><th>Amount asked</th><th>Farmer replied</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {pager.shown.map((r) => (
                  <tr key={r.refund_id}>
                    <td><strong>{refundNumber(r.refund_id)}</strong><span className="admin-cell-sub">{formatDateTime(r.created_at)}</span></td>
                    <td><Link to={`/admin/orders?open=${r.order_id}`} className="admin-link">{orderNumber(r.order_id)}</Link></td>
                    <td>{nameOf(r.buyer_id)}</td>
                    <td>{farmOf(r.farmer_id)}</td>
                    <td>{peso(r.amount_requested)}</td>
                    <td>{r.farmer_response ? 'Yes' : <span className="admin-muted">Not yet</span>}</td>
                    <td><RefundStatus status={r.status} /></td>
                    <td><button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={() => { setParams(new URLSearchParams({ tab, open: String(r.refund_id) })); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="requests" />
      </Panel>
    </div>
  )
}

function Decide({ refund, order, onSaved }) {
  const options = NEXT[refund.status] || []
  const [status, setStatus] = useState(options[0] || '')
  const [message, setMessage] = useState('')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setStatus((NEXT[refund.status] || [])[0] || ''); setMessage(''); setAmount(''); setReference(''); setError('') }, [refund.refund_id, refund.status])

  if (!isOpenRefund(refund)) {
    return (
      <div className="arf__side">
        <p className="arv-state">This request is <strong>{refund.status}</strong>{refund.resolved_at ? ` since ${formatDateTime(refund.resolved_at)}` : ''}. It can no longer be changed.</p>
      </div>
    )
  }

  const needsMessage = ['Approved', 'Rejected', 'Resolved'].includes(status)
  async function save() {
    if (needsMessage && message.trim().length < 5) return setError('Write a message to the buyer explaining the decision.')
    if (status === 'Resolved' && amount !== '' && Number(amount) > 0 && !reference.trim()) return setError('Add the refund reference (e.g. the GCash reference of the refund).')
    setBusy(true); setError('')
    try {
      await adminUpdateRefund(refund.refund_id, { status, message, amount: status === 'Resolved' ? amount : null, reference: status === 'Resolved' ? reference : null })
      onSaved(`Saved: ${refundNumber(refund.refund_id)} is now ${status}. The buyer${status !== refund.status ? ' and the farmer were' : ' was'} notified.`)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
    return undefined
  }

  return (
    <div className="arf__side">
      <label className="afb__label" htmlFor="arf-status">Change status to</label>
      <select id="arf-status" className="afb__select" value={status} onChange={(e) => { setStatus(e.target.value); setError('') }}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
      <label className="afb__label" htmlFor="arf-message">Message to the buyer {needsMessage ? <span className="admin-danger-text">(required)</span> : <span className="admin-muted">(optional)</span>}</label>
      <textarea id="arf-message" className="afb__textarea" rows={4} maxLength={1000} value={message} onChange={(e) => { setMessage(e.target.value); setError('') }}
        placeholder={status === 'Awaiting Farmer Response' ? 'e.g. We asked the farmer to check the delivery.' : status === 'Rejected' ? 'e.g. The farmer showed that both sacks were picked up.' : 'e.g. The farmer confirmed the missing sack. A refund of ₱1,900 will be sent.'} />
      {status === 'Resolved' && (
        <div className="arf__settle">
          <p className="admin-muted">Mark Resolved only after the refund was actually sent (or the issue was settled another way).</p>
          <label className="afb__label" htmlFor="arf-amount">Amount refunded (₱) <span className="admin-muted">(leave empty if no money was refunded)</span></label>
          <input id="arf-amount" className="afb__select" type="number" min="0" step="0.01" max={order ? Number(order.total_amount) : undefined} value={amount} onChange={(e) => setAmount(e.target.value)} />
          <label className="afb__label" htmlFor="arf-ref">Refund reference</label>
          <input id="arf-ref" className="afb__select" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. GCash reference of the refund" />
        </div>
      )}
      {error && <p className="admin-danger-text" role="alert">{error}</p>}
      <div className="av-review__actions">
        <button type="button" className={status === 'Rejected' ? 'admin-btn admin-btn--danger' : 'admin-btn admin-btn--green'} onClick={save} disabled={busy || !status}>{busy ? 'Saving…' : 'Save and notify'}</button>
      </div>
      <p className="admin-muted arv-help">Every change is kept in the request history. Nothing is refunded automatically; the order and payment records are not changed.</p>
    </div>
  )
}
