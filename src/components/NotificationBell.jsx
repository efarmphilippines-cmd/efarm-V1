import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchNotifications, listenForNotifications, markRead, mergeNotifications, ADMIN_TABLE, adminLinkFor } from '../lib/notifications'
import { formatDateTime, orderNumber } from '../lib/orders'
import './NotificationBell.css'

// Bell in the header for CONSUMERS and FARMERS.
// Shows notifications the database created when an order really changed (see lib/notifications.js):
//   consumers: payment marked as paid, order confirmed
//   farmers:   new order, GCash reference sent, payment marked as paid by an admin, order cancelled
// Updates live (Supabase Realtime), when the tab is opened again, and every minute as a backup.
const REFRESH_MS = 60000

// variant 'admin': the admin panel's top bar (admin_notifications table, links into the admin pages)
export default function NotificationBell({ variant }) {
  const { profile } = useAuth()
  const userId = profile?.user_id
  const isFarmer = profile?.user_role === 'farmer'
  const isAdmin = variant === 'admin'
  const table = isAdmin ? ADMIN_TABLE : 'notifications'
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [state, setState] = useState('loading')
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const rows = await fetchNotifications(isAdmin ? 30 : 20, table)
      setItems(rows) // the database list is the truth (it also removes anything no longer visible)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [isAdmin, table])

  // First load, live updates, refresh when the tab comes back, and a slow backup refresh
  useEffect(() => {
    if (!userId) return
    load()
    const stop = listenForNotifications(userId, (row) => setItems((current) => mergeNotifications(current, [row])), table)
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('focus', onFocus)
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [userId, load, table])

  // Escape or a click outside closes the panel
  useEffect(() => {
    if (!open) return
    function onKey(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        boxRef.current?.querySelector('.notif__button')?.focus()
      }
    }
    function onClick(event) {
      if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  const unread = items.filter((n) => !n.is_read)

  async function markAsRead(ids) {
    if (ids.length === 0) return
    setItems((current) => current.map((n) => (ids.includes(n.notification_id) ? { ...n, is_read: true } : n)))
    try {
      await markRead(ids, table)
    } catch {
      load() // put back the real state if saving failed
    }
  }

  function openOrder(note) {
    markAsRead(note.is_read ? [] : [note.notification_id])
    setOpen(false)
    navigate(linkFor(note))
  }

  function linkFor(note) {
    if (isAdmin) return adminLinkFor(note)
    if (note.link) return note.link
    // payment notifications open the farmer's order right at the Payment section
    if (isFarmer && ['gcash_reference', 'payment_updated'].includes(note.kind)) return `/farmer/orders/view?id=${note.order_id}&focus=payment`
    return isFarmer ? `/farmer/orders/view?id=${note.order_id}` : `/orders/view?id=${note.order_id}`
  }

  const label = unread.length > 0 ? `Notifications, ${unread.length} unread` : 'Notifications'

  return (
    <div className={isAdmin ? 'notif notif--admin' : 'notif'} ref={boxRef}>
      <button
        type="button"
        className={isAdmin ? 'admin-top__bell notif__button' : 'site-header__icon notif__button'}
        aria-label={label}
        aria-expanded={open}
        aria-controls="notif-panel"
        onClick={() => {
          if (!open) load()
          setOpen(!open)
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M10.27 21a2 2 0 0 0 3.46 0" />
          <path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" />
        </svg>
        {unread.length > 0 && <span className="notif__badge" aria-hidden="true">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>

      {open && (
        <div className="notif__panel" id="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif__head">
            <h2>
              Notifications
              {unread.length > 0 && <span className="notif__count">{unread.length} new</span>}
            </h2>
            {unread.length > 0 && (
              <button type="button" className="notif__mark-all" onClick={() => markAsRead(unread.map((n) => n.notification_id))}>
                Mark all as read
              </button>
            )}
          </div>

          {state === 'error' && items.length === 0 ? (
            <p className="notif__empty">Notifications could not be loaded. Please try again in a moment.</p>
          ) : state === 'loading' && items.length === 0 ? (
            <p className="notif__empty">Loading…</p>
          ) : items.length === 0 ? (
            <div className="notif__empty">
              <span className="notif__empty-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24"><path d="M10.27 21a2 2 0 0 0 3.46 0" /><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" /></svg>
              </span>
              <strong>No notifications yet</strong>
              <p>{isAdmin
                ? 'You’ll see new sign-ups, new orders, payments and cancellations here.'
                : isFarmer
                ? 'We’ll let you know here when a buyer orders from you, sends a GCash reference or cancels an order.'
                : 'We’ll let you know here when a farmer confirms your order or marks your payment as paid.'}</p>
            </div>
          ) : (
            <ul className="notif__list">
              {items.map((note) => (
                <li key={note.notification_id} className={note.is_read ? 'notif__item' : 'notif__item is-unread'}>
                  <span className={`notif__kind notif__kind--${note.kind}`} aria-hidden="true">
                    {KIND[note.kind]?.icon === 'peso' ? <PesoIcon /> : KIND[note.kind]?.icon === 'cart' ? <CartIcon /> : KIND[note.kind]?.icon === 'x' ? <XIcon /> : KIND[note.kind]?.icon === 'user' ? <PersonIcon /> : <CheckIcon />}
                  </span>
                  <div className="notif__body">
                    <div className="notif__top">
                      <p className="notif__title">
                        {KIND[note.kind]?.title ?? 'Order update'}
                        {!note.is_read && <span className="sr-only"> (unread)</span>}
                      </p>
                      <time className="notif__time" dateTime={note.created_at}>{formatDateTime(note.created_at)}</time>
                    </div>
                    <p className="notif__text">{note.message}</p>
                    <div className="notif__actions">
                      <button type="button" className="notif__link" onClick={() => openOrder(note)}>
                        {note.kind === 'new_review' ? 'See review' : note.kind === 'low_review' ? 'Open review' : note.kind.startsWith('refund') ? 'Open refund request' : note.order_id ? `View order ${orderNumber(note.order_id)}` : note.link ? 'Open' : 'View account'} <span aria-hidden="true">›</span>
                      </button>
                      {!note.is_read && (
                        <button type="button" className="notif__read" onClick={() => markAsRead([note.notification_id])}>
                          Mark as read
                        </button>
                      )}
                    </div>
                  </div>
                  {!note.is_read && <span className="notif__dot" aria-hidden="true" />}
                </li>
              ))}
            </ul>
          )}

          <Link to={isAdmin ? '/admin/notifications' : isFarmer ? '/farmer/notifications' : '/orders'} className="notif__footer" onClick={() => setOpen(false)}>{isAdmin || isFarmer ? 'See all notifications' : 'See all my orders'}</Link>
        </div>
      )}
    </div>
  )
}

const KIND = {
  payment_paid: { title: 'Payment marked as paid', icon: 'peso' },
  order_confirmed: { title: 'Order confirmed', icon: 'check' },
  new_order: { title: 'New order received', icon: 'cart' },
  gcash_reference: { title: 'GCash reference received', icon: 'peso' },
  farmer_payment_paid: { title: 'Payment marked as paid', icon: 'peso' },
  order_cancelled: { title: 'Order cancelled', icon: 'x' },
  new_consumer: { title: 'New consumer', icon: 'user' },
  new_farmer: { title: 'New farmer to approve', icon: 'user' },
  order_paid: { title: 'Payment marked as paid', icon: 'peso' },
  // SQL 12
  order_placed: { title: 'Order placed', icon: 'cart' },
  payment_submitted: { title: 'Payment details sent', icon: 'peso' },
  payment_rejected: { title: 'Payment not verified', icon: 'x' },
  payment_undone: { title: 'Payment changed to Unpaid', icon: 'peso' },
  order_completed: { title: 'Order completed', icon: 'check' },
  buyer_order_cancelled: { title: 'Order cancelled', icon: 'x' },
  payment_updated: { title: 'Payment details updated', icon: 'peso' },
  // SQL 13
  account_approved: { title: 'Account approved', icon: 'check' },
  account_rejected: { title: 'Application not approved', icon: 'x' },
  verification_submitted: { title: 'Farmer ID to verify', icon: 'user' },
  farmer_reviewed: { title: 'Farmer application reviewed', icon: 'user' },
  // SQL 14 / 15
  order_ready: { title: 'Ready for pick-up', icon: 'check' },
  report_update: { title: 'Reply to your report', icon: 'check' },
  report_submitted: { title: 'New feedback / report', icon: 'x' },
  // SQL 16
  order_out_for_delivery: { title: 'Out for delivery', icon: 'cart' },
  order_handed_over: { title: 'Please confirm receipt', icon: 'check' },
  order_received: { title: 'Buyer received the order', icon: 'check' },
  // SQL 17
  new_review: { title: 'New product review', icon: 'check' },
  review_hidden: { title: 'Review hidden by eFarm', icon: 'x' },
  review_shown: { title: 'Review visible again', icon: 'check' },
  low_review: { title: 'Low rating (1–2 stars)', icon: 'x' },
  // SQL 18
  refund_request: { title: 'Refund request', icon: 'x' },
  refund_update: { title: 'Refund request update', icon: 'check' },
  refund_submitted: { title: 'New refund request', icon: 'x' },
  refund_farmer_response: { title: 'Farmer responded to a refund request', icon: 'check' },
  // SQL 19
  cancel_request: { title: 'Cancellation request', icon: 'x' },
  cancel_request_decided: { title: 'Cancellation request answered', icon: 'check' },
  refund_recorded: { title: 'Refund recorded', icon: 'check' },
  payment_reminder: { title: 'Payment reminder', icon: 'x' },
  cancel_request_waiting: { title: 'Cancellation request waiting 48h', icon: 'x' },
  payment_check_waiting: { title: 'Payment unchecked for 48h', icon: 'x' },
  payment_overdue: { title: 'Payment check overdue', icon: 'x' },
}

function CartIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="20" r="1.3" />
      <circle cx="18" cy="20" r="1.3" />
      <path d="M2.5 3h2.6l2.4 12h11.2l2-8.5H6.3" />
    </svg>
  )
}

function PersonIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

function PesoIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 20V4h5a4.5 4.5 0 0 1 0 9H8" />
      <path d="M5 8h14M5 11h14" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}
