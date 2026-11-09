import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { PageHead, Panel, Pager, usePages } from '../components/admin/AdminUi'
import { BellIcon } from '../components/admin/AdminIcons'
import { fetchNotifications, markRead, ADMIN_TABLE, adminLinkFor } from '../lib/notifications'
import { formatDateTime } from '../lib/orders'

// Notifications (admins) — /admin/notifications
// The same notifications as the bell, in one organized list. "Needs action" = things an admin must do;
// "For your information" = activity to monitor. Nothing new is created here.
const ACTION_KINDS = ['verification_submitted', 'payment_rejected', 'report_submitted', 'new_farmer', 'low_review', 'refund_submitted', 'refund_farmer_response', 'cancel_request_waiting', 'payment_check_waiting', 'payment_overdue']
const TITLES = {
  verification_submitted: 'Farmer ID to verify', payment_rejected: 'Payment not verified', report_submitted: 'New feedback / report',
  new_farmer: 'New farmer registered', farmer_reviewed: 'Farmer application reviewed', new_consumer: 'New consumer',
  new_order: 'New order', order_paid: 'Payment marked as paid', order_cancelled: 'Order cancelled', low_review: 'Low rating (1–2 stars)', refund_submitted: 'New refund request', refund_farmer_response: 'Farmer responded to a refund request', cancel_request_waiting: 'Cancellation request waiting 48 hours', payment_check_waiting: 'Payment unchecked for 48 hours', payment_overdue: 'Payment check overdue (2 days after the deadline)',
}


export default function AdminNotifications() {
  const [items, setItems] = useState(null)
  const [tab, setTab] = useState('action')
  const [onlyUnread, setOnlyUnread] = useState(false)

  const load = useCallback(() => fetchNotifications(300, ADMIN_TABLE).then(setItems).catch(() => setItems([])), [])
  useEffect(() => { load() }, [load])

  const isAction = (n) => ACTION_KINDS.includes(n.kind)
  const tabs = [
    { key: 'action', label: 'Needs action', test: isAction },
    { key: 'info', label: 'For your information', test: (n) => !isAction(n) },
    { key: 'all', label: 'All', test: () => true },
  ]
  const rows = (items || []).filter(tabs.find((t) => t.key === tab).test).filter((n) => !onlyUnread || !n.is_read)
  const pager = usePages(rows, 15, [tab, onlyUnread].join('|'))
  const unreadShown = rows.filter((n) => !n.is_read).map((n) => n.notification_id)

  async function read(ids) {
    if (!ids.length) return
    setItems((list) => list.map((n) => (ids.includes(n.notification_id) ? { ...n, is_read: true } : n)))
    await markRead(ids, ADMIN_TABLE).catch(() => load())
  }

  return (
    <div className="admin-page">
      <PageHead title="Notifications" subtitle="Important marketplace activity. Items that need an admin come first." />
      <Panel title="All notifications" icon={BellIcon}
        action={<button type="button" className="admin-btn admin-btn--outline" disabled={!unreadShown.length} onClick={() => read(unreadShown)}>Mark shown as read</button>}>
        <div className="admin-tabs" role="tablist" aria-label="Notification type">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.key)}>
              {t.label} ({(items || []).filter(t.test).filter((n) => !n.is_read).length} unread)
            </button>
          ))}
        </div>
        <label className="anl-filter"><input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} /> Unread only</label>
        {!items ? <p className="admin-empty">Loading…</p> : rows.length === 0 ? <p className="admin-empty">Nothing here.</p> : (
          <ul className="anl">
            {pager.shown.map((n) => (
              <li key={n.notification_id} className={n.is_read ? 'anl__item' : 'anl__item is-unread'}>
                <span className={`anl__dot${isAction(n) ? ' anl__dot--action' : ''}`} aria-hidden="true" />
                <div className="anl__body">
                  <p className="anl__title">{TITLES[n.kind] ?? 'Update'}{!n.is_read && <span className="sr-only"> (unread)</span>}</p>
                  <p className="anl__text">{n.message}</p>
                  <p className="anl__meta">{formatDateTime(n.created_at)}</p>
                </div>
                <div className="anl__actions">
                  <Link to={adminLinkFor(n)} className="admin-btn admin-btn--outline admin-btn--small" onClick={() => read(n.is_read ? [] : [n.notification_id])}>Open</Link>
                  {!n.is_read && <button type="button" className="admin-link" onClick={() => read([n.notification_id])}>Mark as read</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pager pager={pager} noun="notifications" />
      </Panel>
    </div>
  )
}
