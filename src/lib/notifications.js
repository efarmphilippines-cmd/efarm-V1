import { supabase } from './supabase'

// Consumer notifications (needs supabase/07_consumer_delivery.sql).
// The DATABASE writes them (trigger on orders) only when an order really changes:
//   payment_paid     → the farmer/admin marked the payment as Paid
//   order_confirmed  → the farmer confirmed the order (Pending → Confirmed)
// The website can only read the logged-in user's own rows and mark them as read.

const COLUMNS = 'notification_id, order_id, kind, message, is_read, created_at'
// Admins have their own table (supabase/10_admin_accounts.sql); it also says which account an event is about
export const ADMIN_TABLE = 'admin_notifications'
// (link: needs 12_payment_review_notifications.sql — used for notifications that are not about one order)
// review_id: SQL 17 · refund_id: SQL 18
const columnsFor = (table) => (table === ADMIN_TABLE ? `${COLUMNS}, subject_user_id, report_id, review_id, refund_id` : `${COLUMNS}, link`) // report_id: SQL 15

export async function fetchNotifications(limit = 20, table = 'notifications') {
  const { data, error } = await supabase
    .from(table)
    .select(columnsFor(table))
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function markRead(ids, table = 'notifications') {
  if (ids.length === 0) return
  const { error } = await supabase.from(table).update({ is_read: true }).in('notification_id', ids)
  if (error) throw error
}

// Live updates: calls onNew(row) when the database adds a notification for this user.
// Returns a function that stops listening. (RLS still applies to what Realtime sends.)
export function listenForNotifications(userId, onNew, table = 'notifications') {
  if (!supabase?.channel) return () => {}
  const channel = supabase
    .channel(`${table}-${userId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `user_id=eq.${userId}` }, (payload) => {
      if (payload?.new) onNew(payload.new)
    })
    .subscribe()
  return () => {
    supabase.removeChannel(channel)
  }
}

// Newest first, one row per notification_id (protects against repeated live messages after a reconnect)
export function mergeNotifications(current, incoming) {
  const byId = new Map(current.map((n) => [n.notification_id, n]))
  for (const row of incoming) byId.set(row.notification_id, { ...byId.get(row.notification_id), ...row })
  return [...byId.values()].sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.notification_id - a.notification_id)
}

// Where an admin notification leads (bell + Notifications page)
export function adminLinkFor(note) {
  if (note.kind === 'verification_submitted' || note.kind === 'farmer_reviewed' || note.kind === 'new_farmer') return `/admin/verification?open=${note.subject_user_id}`
  if (note.kind === 'report_submitted' && note.report_id) return `/admin/feedback?open=${note.report_id}`
  if (note.kind.startsWith('refund')) return note.refund_id ? `/admin/refunds?open=${note.refund_id}` : '/admin/refunds'
  if (note.kind === 'low_review') return note.review_id ? `/admin/reviews?open=${note.review_id}` : '/admin/reviews'
  if (note.order_id) return `/admin/orders?open=${note.order_id}`
  return note.subject_user_id ? `/admin/accounts/view?id=${note.subject_user_id}` : '/admin'
}
