import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import FarmerNav from '../components/FarmerNav'
import { fetchNotifications, markRead } from '../lib/notifications'
import { formatDateTime, orderNumber } from '../lib/orders'
import '../components/ConsumerPages.css'
import './FarmerSales.css'

// Notifications (farmers) — /farmer/notifications
// The same notifications as the bell, sorted into what the farmer needs to do.
const GROUPS = [
  { key: 'all', label: 'All', kinds: null },
  { key: 'orders', label: 'New orders', kinds: ['new_order'] },
  { key: 'verify', label: 'Payments to verify', kinds: ['gcash_reference', 'payment_updated'] },
  { key: 'paid', label: 'Verified payments', kinds: ['farmer_payment_paid'] },
  { key: 'received', label: 'Received by buyer', kinds: ['order_received'] },
  { key: 'reviews', label: 'Reviews', kinds: ['new_review'] },
  { key: 'refunds', label: 'Refund requests', kinds: ['refund_request'] },
  { key: 'cancel', label: 'Cancellations', kinds: ['order_cancelled', 'cancel_request', 'cancel_request_decided'] },
  { key: 'other', label: 'Account & other', kinds: ['account_approved', 'account_rejected', 'case_opened', 'case_update', 'order_handover_due'] },
]
const TITLE = {
  new_order: 'New order', gcash_reference: 'Payment to verify', payment_updated: 'Payment details updated', farmer_payment_paid: 'Payment marked as paid',
  order_cancelled: 'Order cancelled', order_received: 'Buyer received the order', account_approved: 'Account approved', account_rejected: 'Application not approved',
  new_review: 'New review', refund_request: 'Refund request', cancel_request: 'Cancellation request', case_opened: 'Order problem reported',
}
const linkFor = (n) => n.link || (['gcash_reference', 'payment_updated'].includes(n.kind) ? `/farmer/orders/view?id=${n.order_id}&focus=payment` : n.order_id ? `/farmer/orders/view?id=${n.order_id}` : '/farmer')

export default function FarmerNotifications() {
  const [items, setItems] = useState(null)
  const [group, setGroup] = useState('all')
  const load = useCallback(() => fetchNotifications(300).then(setItems).catch(() => setItems([])), [])
  useEffect(() => { load() }, [load])

  const inGroup = (g) => (n) => {
    const def = GROUPS.find((x) => x.key === g)
    if (!def.kinds) return true
    if (g === 'other') return !GROUPS.slice(1, -1).some((x) => x.kinds.includes(n.kind))
    return def.kinds.includes(n.kind)
  }
  const rows = (items || []).filter(inGroup(group))
  const unread = rows.filter((n) => !n.is_read).map((n) => n.notification_id)

  async function read(ids) {
    if (!ids.length) return
    setItems((list) => list.map((n) => (ids.includes(n.notification_id) ? { ...n, is_read: true } : n)))
    await markRead(ids).catch(() => load())
  }

  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell">
        <FarmerNav />
        <header className="fm-head">
          <div>
            <h1>Notifications</h1>
            <p className="fm-head__lead">New orders, payments to check and other updates about your shop.</p>
          </div>
          <button type="button" className="cf-btn cf-btn--ghost" disabled={!unread.length} onClick={() => read(unread)}>Mark all shown as read</button>
        </header>
        <div className="fs-seg fn-tabs" role="tablist" aria-label="Notification type">
          {GROUPS.map((g) => {
            const count = (items || []).filter(inGroup(g.key)).filter((n) => !n.is_read).length
            return <button key={g.key} type="button" role="tab" aria-selected={group === g.key} className={group === g.key ? 'is-on' : ''} onClick={() => setGroup(g.key)}>{g.label}{count ? ` (${count})` : ''}</button>
          })}
        </div>
        <section className="cf-card fs-card">
          {!items ? <p className="page-message">Loading…</p> : rows.length === 0 ? <p className="cf-hint">Nothing here yet.</p> : (
            <ul className="fn-list">
              {rows.map((n) => (
                <li key={n.notification_id} className={n.is_read ? '' : 'is-unread'}>
                  <div>
                    <p className="fn-title">{TITLE[n.kind] || 'Update'}{n.order_id ? ` · ${orderNumber(n.order_id)}` : ''}</p>
                    <p className="fn-text">{n.message}</p>
                    <p className="fs-sub">{formatDateTime(n.created_at)}</p>
                  </div>
                  <div className="fn-actions">
                    <Link to={linkFor(n)} className="cf-btn cf-btn--ghost fn-open" onClick={() => read(n.is_read ? [] : [n.notification_id])}>{['gcash_reference', 'payment_updated'].includes(n.kind) ? 'Review payment' : n.kind === 'new_review' ? 'See review' : n.kind === 'refund_request' ? 'Open request' : 'Open'}</Link>
                    {!n.is_read && <button type="button" className="cf-link" onClick={() => read([n.notification_id])}>Mark as read</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
