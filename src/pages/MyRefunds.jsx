import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { fetchMyOrders, orderNumber, formatDateTime } from '../lib/orders'
import { useAuth } from '../context/AuthContext'
import { peso } from '../lib/pricing'
import { fetchRefunds, refundNumber, isOpenRefund } from '../lib/refunds'
import { RefundStatus, RefundDetail } from '../components/RefundBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import './BuyerFlow.css'

// Refund Requests (buyers) — /account/refunds — the status of every request the buyer sent.
export default function MyRefunds() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const [refunds, setRefunds] = useState(null)
  const [orders, setOrders] = useState({})
  const [error, setError] = useState(false)
  const openId = Number(params.get('open')) || null

  useEffect(() => {
    let live = true
    Promise.all([fetchRefunds(), fetchMyOrders('buyer', profile.user_id)])
      .then(([list, mine]) => { if (live) { setRefunds(list.filter((r) => r.buyer_id === profile.user_id)); setOrders(Object.fromEntries(mine.map((o) => [o.order_id, o]))) } })
      .catch(() => live && setError(true))
    return () => { live = false }
  }, [profile.user_id])

  useEffect(() => {
    if (openId && refunds) document.getElementById(`refund-${openId}`)?.scrollIntoView({ block: 'start' })
  }, [openId, refunds])

  return (
    <div className="cf-page">
      <div className="cf-shell bf bf--wide">
        <header className="bf-head">
          <h1>Refund Requests</h1>
          <p>The status of the refund requests you sent. eFarm and the farmer review each one; you are notified of every update.</p>
        </header>
        {error && <p className="cf-note cf-note--error">Your refund requests could not be loaded. Please refresh the page.</p>}
        {refunds && refunds.length === 0 && (
          <div className="cf-card bf-empty">
            <p>You have not sent any refund requests.</p>
            <p className="cf-hint">To request a refund, open a delivered or picked-up order and choose “Request a Refund”.</p>
            <Link to="/orders" className="cf-btn cf-btn--ghost">Go to My Orders</Link>
          </div>
        )}
        {refunds && refunds.length > 0 && (
          <ul className="bf-list">
            {refunds.map((r) => {
              const open = openId === r.refund_id
              return (
                <li key={r.refund_id} id={`refund-${r.refund_id}`} className={`cf-card bf-refund${open ? ' is-open' : ''}`}>
                  <button type="button" className="bf-refund__top" aria-expanded={open}
                    onClick={() => setParams(open ? new URLSearchParams() : new URLSearchParams({ open: String(r.refund_id) }))}>
                    <span>
                      <strong>{refundNumber(r.refund_id)}</strong>
                      <span className="bf-muted"> · Order {orderNumber(r.order_id)} · {formatDateTime(r.created_at)}</span>
                    </span>
                    <span className="bf-refund__right"><span className="bf-refund__amt">{peso(r.amount_requested)}</span><RefundStatus status={r.status} /></span>
                  </button>
                  {open && (
                    <div className="bf-refund__body">
                      <RefundDetail refund={r} order={orders[r.order_id]} viewer="buyer" />
                      <div className="bf-actions">
                        <Link to={`/orders/view?id=${r.order_id}`} className="cf-btn cf-btn--ghost">View order</Link>
                        {isOpenRefund(r) && <span className="cf-hint">eFarm will notify you when there is an update.</span>}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
