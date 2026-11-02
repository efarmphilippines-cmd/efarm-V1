import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchNotifications, listenForNotifications, markRead, mergeNotifications } from '../lib/notifications'
import { formatDateTime, orderNumber } from '../lib/orders'
import './NotificationBell.css'

// Bell in the header for CONSUMERS (buyer accounts) only.
// Shows notifications the database created when an order really changed:
// "payment marked as paid" and "order confirmed by the farmer" (see lib/notifications.js).
// Updates live (Supabase Realtime), when the tab is opened again, and every minute as a backup.
const REFRESH_MS = 60000

export default function NotificationBell() {
  const { profile } = useAuth()
  const userId = profile?.user_id
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [state, setState] = useState('loading')
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const rows = await fetchNotifications()
      setItems(rows) // the database list is the truth (it also removes anything no longer visible)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [])

  // First load, live updates, refresh when the tab comes back, and a slow backup refresh
  useEffect(() => {
    if (!userId) return
    load()
    const stop = listenForNotifications(userId, (row) => setItems((current) => mergeNotifications(current, [row])))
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
  }, [userId, load])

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
      await markRead(ids)
    } catch {
      load() // put back the real state if saving failed
    }
  }

  function openOrder(note) {
    markAsRead(note.is_read ? [] : [note.notification_id])
    setOpen(false)
    navigate(`/orders/view?id=${note.order_id}`)
  }

  const label = unread.length > 0 ? `Notifications, ${unread.length} unread` : 'Notifications'

  return (
    <div className="notif" ref={boxRef}>
      <button
        type="button"
        className="site-header__icon notif__button"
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
              <p>We’ll let you know here when a farmer confirms your order or marks your payment as paid.</p>
            </div>
          ) : (
            <ul className="notif__list">
              {items.map((note) => (
                <li key={note.notification_id} className={note.is_read ? 'notif__item' : 'notif__item is-unread'}>
                  <span className={`notif__kind notif__kind--${note.kind}`} aria-hidden="true">
                    {note.kind === 'payment_paid' ? <PesoIcon /> : <CheckIcon />}
                  </span>
                  <div className="notif__body">
                    <div className="notif__top">
                      <p className="notif__title">
                        {note.kind === 'payment_paid' ? 'Payment marked as paid' : 'Order confirmed'}
                        {!note.is_read && <span className="sr-only"> (unread)</span>}
                      </p>
                      <time className="notif__time" dateTime={note.created_at}>{formatDateTime(note.created_at)}</time>
                    </div>
                    <p className="notif__text">{note.message}</p>
                    <div className="notif__actions">
                      <button type="button" className="notif__link" onClick={() => openOrder(note)}>
                        View order {orderNumber(note.order_id)} <span aria-hidden="true">›</span>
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

          <Link to="/orders" className="notif__footer" onClick={() => setOpen(false)}>See all my orders</Link>
        </div>
      )}
    </div>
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
