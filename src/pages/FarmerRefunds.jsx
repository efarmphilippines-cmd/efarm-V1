import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import FarmerNav from '../components/FarmerNav'
import { useAuth } from '../context/AuthContext'
import { fetchMyOrders, fetchPeople, orderNumber, formatDateTime } from '../lib/orders'
import { peso } from '../lib/pricing'
import { fetchRefunds, farmerRespond, refundNumber, isOpenRefund } from '../lib/refunds'
import { RefundStatus, RefundDetail } from '../components/RefundBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import './BuyerFlow.css'

// Refund requests (farmers) — /farmer/refunds
// Requests from buyers about the farmer's own orders. The farmer explains what happened;
// eFarm admins decide. The buyer's photos are only shown to eFarm (privacy).
export default function FarmerRefunds() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const [refunds, setRefunds] = useState(null)
  const [orders, setOrders] = useState({})
  const [buyers, setBuyers] = useState({})
  const [error, setError] = useState(false)
  const openId = Number(params.get('open')) || null

  const load = useCallback(async () => {
    try {
      const [list, mine] = await Promise.all([fetchRefunds(), fetchMyOrders('farmer', profile.user_id)])
      const own = list.filter((r) => r.farmer_id === profile.user_id)
      setOrders(Object.fromEntries(mine.map((o) => [o.order_id, o])))
      setBuyers(await fetchPeople([...new Set(own.map((r) => r.buyer_id))]).catch(() => ({})))
      setRefunds(own)
    } catch {
      setError(true)
    }
  }, [profile.user_id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (openId && refunds) document.getElementById(`refund-${openId}`)?.scrollIntoView({ block: 'start' })
  }, [openId, refunds])

  const waiting = (refunds || []).filter((r) => isOpenRefund(r) && !r.farmer_response).length
  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell">
        <FarmerNav />
        <div className="bf bf--wide frf">
          <header className="bf-head">
            <h1>Refund Requests</h1>
            <p>Buyers can ask for a refund when products did not arrive. Tell eFarm what happened; eFarm reviews the request and decides.{waiting ? ` ${waiting} ${waiting === 1 ? 'request is' : 'requests are'} waiting for your response.` : ''}</p>
          </header>
          {error && <p className="cf-note cf-note--error">Refund requests could not be loaded. Please refresh the page.</p>}
          {refunds && refunds.length === 0 && <div className="cf-card bf-empty"><p>No refund requests. That is good news!</p></div>}
          {refunds && refunds.length > 0 && (
            <ul className="bf-list">
              {refunds.map((r) => {
                const open = openId === r.refund_id
                const buyer = buyers[r.buyer_id]
                return (
                  <li key={r.refund_id} id={`refund-${r.refund_id}`} className={`cf-card bf-refund${open ? ' is-open' : ''}`}>
                    <button type="button" className="bf-refund__top" aria-expanded={open}
                      onClick={() => setParams(open ? new URLSearchParams() : new URLSearchParams({ open: String(r.refund_id) }))}>
                      <span>
                        <strong>{refundNumber(r.refund_id)}</strong>
                        <span className="bf-muted"> · Order {orderNumber(r.order_id)} · {buyer?.full_name || orders[r.order_id]?.contact_name || 'Buyer'} · {formatDateTime(r.created_at)}</span>
                        {isOpenRefund(r) && !r.farmer_response && <span className="frf-flag">Needs your response</span>}
                      </span>
                      <span className="bf-refund__right"><span className="bf-refund__amt">{peso(r.amount_requested)}</span><RefundStatus status={r.status} /></span>
                    </button>
                    {open && (
                      <div className="bf-refund__body">
                        <RefundDetail refund={r} order={orders[r.order_id]} viewer="farmer" />
                        {isOpenRefund(r) && <Respond refund={r} onSaved={load} />}
                        <div className="bf-actions"><Link to={`/farmer/orders/view?id=${r.order_id}`} className="cf-btn cf-btn--ghost">View order</Link></div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

function Respond({ refund, onSaved }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  async function send(event) {
    event.preventDefault()
    if (text.trim().length < 5) return setError('Please write your response (at least 5 characters).')
    setBusy(true); setError('')
    try {
      await farmerRespond(refund.refund_id, text)
      setText(''); setDone('Your response was sent to eFarm and the buyer.')
      await onSaved()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
    return undefined
  }
  return (
    <form className="frf-respond" onSubmit={send} noValidate>
      <label htmlFor={`frf-${refund.refund_id}`}>{refund.farmer_response ? 'Add to your response' : 'Your response'}</label>
      <textarea id={`frf-${refund.refund_id}`} rows={3} maxLength={1000} value={text} onChange={(e) => { setText(e.target.value); setError('') }}
        placeholder="e.g. Only one sack was loaded by mistake. I can deliver the missing sack on Saturday or return ₱1,900." />
      {error && <p className="cf-error">{error}</p>}
      {done && <p className="cf-note cf-note--ok" role="status">{done}</p>}
      <div className="bf-actions"><button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Sending…' : 'Send response'}</button></div>
    </form>
  )
}
