import { supabase } from './supabase'

// Refund requests (needs supabase/18_refunds_receipt_rating.sql).
// The buyer of a delivered / picked-up order asks; the farmer of that order responds; eFarm admins decide.
// Every read goes through Row Level Security (buyer: own requests, farmer: requests on their orders,
// admins: all). Nothing is refunded automatically and the order / payment records are never changed here.

export const REFUND_BUCKET = 'refund-files'
export const REFUND_WINDOW_DAYS = 7
export const REFUND_REASONS = [
  { value: 'not_received', label: 'I did not receive some or all of the products' },
]
export const REASON_LABEL = Object.fromEntries(REFUND_REASONS.map((r) => [r.value, r.label]))
export const REFUND_STATUSES = ['Submitted', 'Under Review', 'Awaiting Farmer Response', 'Approved', 'Rejected', 'Resolved']
export const OPEN_REFUND = ['Submitted', 'Under Review', 'Awaiting Farmer Response', 'Approved']
export const isOpenRefund = (r) => OPEN_REFUND.includes(r.status)
export const refundNumber = (id) => `RF-${String(id).padStart(5, '0')}`
export const STATUS_TONE = {
  Submitted: 'orange', 'Under Review': 'yellow', 'Awaiting Farmer Response': 'yellow', Approved: 'blue', Rejected: 'red', Resolved: 'green',
}
export const STATUS_NOTE = {
  Submitted: 'eFarm received your request. The first review is usually within 24 hours.',
  'Under Review': 'eFarm is reviewing your request.',
  'Awaiting Farmer Response': 'eFarm asked the farmer to respond.',
  Approved: 'Your refund was approved. eFarm will update this request when it has been sent.',
  Rejected: 'Your request was not approved. See eFarm’s message below.',
  Resolved: 'This request is settled.',
}

const COLUMNS = 'refund_id, order_id, buyer_id, farmer_id, reason, description, attachments, amount_requested, status, farmer_response, farmer_responded_at, admin_message, refund_amount, refund_reference, handled_by, resolved_at, created_at, updated_at'

export async function fetchRefunds() {
  const { data, error } = await supabase.from('refund_requests').select(COLUMNS).order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

// Items (with product names from the order) and the full history of one request
export async function fetchRefundDetails(refundId) {
  const [items, events] = await Promise.all([
    supabase.from('refund_request_items').select('refund_id, order_item_id, quantity_missing').eq('refund_id', refundId),
    supabase.from('refund_events').select('event_id, refund_id, actor_role, status, message, created_at').eq('refund_id', refundId).order('created_at', { ascending: true }),
  ])
  if (items.error) throw items.error
  if (events.error) throw events.error
  return { items: items.data || [], events: events.data || [] }
}

// Can this order get a refund request now? (the database checks the same rules again)
export function refundEligibility(order, refunds = []) {
  const open = refunds.find((r) => r.order_id === order.order_id && isOpenRefund(r))
  if (open) return { ok: false, open }
  if (!['HandedOver', 'Completed'].includes(order.order_status)) return { ok: false, why: 'After the farmer marks the order as delivered or picked up.' }
  const since = new Date(order.handed_over_at || order.completed_at || order.order_date).getTime()
  if (Date.now() - since > REFUND_WINDOW_DAYS * 864e5) return { ok: false, why: `Refund requests can be sent within ${REFUND_WINDOW_DAYS} days after delivery or pick-up.`, late: true }
  return { ok: true }
}

export function checkRefund({ reason, picked, description }) {
  const errors = {}
  if (!reason) errors.reason = 'Choose a reason.'
  if (!Object.values(picked).some((q) => q > 0)) errors.items = 'Choose at least one product that you did not receive.'
  const d = description.trim().length
  if (d < 10) errors.description = 'Please explain what happened (at least 10 characters).'
  else if (d > 2000) errors.description = 'Keep it under 2000 characters.'
  return errors
}

export async function uploadRefundPhoto(userId, orderId, file) {
  const path = `${userId}/${orderId}/refund-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${file.type === 'image/png' ? 'png' : 'jpg'}`
  const { error } = await supabase.storage.from(REFUND_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}

export async function removeRefundPhotos(paths) {
  if (paths.length) await supabase.storage.from(REFUND_BUCKET).remove(paths)
}

export async function refundPhotoLink(path) {
  const { data, error } = await supabase.storage.from(REFUND_BUCKET).createSignedUrl(path, 600)
  if (error) throw error
  return data?.signedUrl || ''
}

export async function submitRefundRequest({ orderId, reason, picked, description, attachments }) {
  const items = Object.entries(picked).filter(([, q]) => q > 0).map(([id, q]) => ({ order_item_id: Number(id), quantity: q }))
  const { data, error } = await supabase.rpc('submit_refund_request', {
    p_order_id: orderId, p_reason: reason, p_items: items, p_description: description.trim(), p_attachments: attachments,
  })
  if (error) throw error
  return data
}

export async function farmerRespond(refundId, message) {
  const { error } = await supabase.rpc('farmer_respond_refund', { p_refund_id: refundId, p_message: message.trim() })
  if (error) throw error
}

export async function adminUpdateRefund(refundId, { status, message, amount, reference }) {
  const { error } = await supabase.rpc('admin_update_refund', {
    p_refund_id: refundId, p_status: status, p_message: message?.trim() || null,
    p_refund_amount: amount === '' || amount == null ? null : Number(amount), p_refund_reference: reference?.trim() || null,
  })
  if (error) throw error
}

export const ACTOR = { buyer: 'Buyer', farmer: 'Farmer', admin: 'eFarm' }
