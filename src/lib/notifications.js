import { supabase } from './supabase'

// Consumer notifications (needs supabase/07_consumer_delivery.sql).
// The DATABASE writes them (trigger on orders) only when an order really changes:
//   payment_paid     → the farmer/admin marked the payment as Paid
//   order_confirmed  → the farmer confirmed the order (Pending → Confirmed)
// The website can only read the logged-in user's own rows and mark them as read.

const COLUMNS = 'notification_id, order_id, kind, message, is_read, created_at'

export async function fetchNotifications(limit = 20) {
  const { data, error } = await supabase
    .from('notifications')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function markRead(ids) {
  if (ids.length === 0) return
  const { error } = await supabase.from('notifications').update({ is_read: true }).in('notification_id', ids)
  if (error) throw error
}

// Live updates: calls onNew(row) when the database adds a notification for this user.
// Returns a function that stops listening. (RLS still applies to what Realtime sends.)
export function listenForNotifications(userId, onNew) {
  if (!supabase?.channel) return () => {}
  const channel = supabase
    .channel(`notifications-${userId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, (payload) => {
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
