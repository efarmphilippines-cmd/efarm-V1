import { supabase } from './supabase'

// Order emails (needs supabase/20_email_notifications.sql + api/send-emails.js).
// The DATABASE decides when an email is queued (real order / refund changes only); the website never
// queues or sends one itself. Admins can only look at the outbox, retry a failed email, and wake up
// the sender. Only admins can read the outbox (row level security).

export const EMAIL_API = import.meta.env.VITE_EMAIL_API_URL || '/api/send-emails'

export const EMAIL_KIND = {
  order_confirmed: 'Order confirmed',
  order_completed: 'Order completed',
  refund_processed: 'Refund processed',
  new_order: 'New order (farmer)',
}

export const EMAIL_STATUS = {
  pending: { label: 'Waiting to send', tone: 'yellow' },
  sending: { label: 'Sending', tone: 'mint' },
  sent: { label: 'Sent', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
  skipped: { label: 'Not sent', tone: 'grey' },
}

export async function fetchEmailOutbox() {
  const { data, error } = await supabase
    .from('email_outbox')
    .select('email_id, kind, order_id, refund_id, recipient_id, recipient_role, status, attempts, last_error, sent_to, event_at, sent_at, created_at')
    .order('email_id', { ascending: false })
    .limit(500)
  if (error) throw error
  return (data || []).sort((a, b) => b.email_id - a.email_id)
}

export async function retryEmail(emailId) {
  const { error } = await supabase.rpc('admin_retry_email', { p_email_id: emailId })
  if (error) throw error
}

// Wakes up api/send-emails.js. It only sends what the database has queued, so this is safe to press.
export async function sendQueuedNow() {
  const response = await fetch(EMAIL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  let body = null
  try { body = await response.json() } catch { body = null }
  if (!response.ok || !body) throw new Error(body?.message || `The email sender did not answer (${response.status}).`)
  return body
}
