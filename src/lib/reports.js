import { supabase } from './supabase'

// Feedback and Reports (needs supabase/15_feedback_reports.sql).
// Buyers send them; only the buyer and eFarm admins can read them. Photos are PRIVATE ('report-files').

export const REPORT_BUCKET = 'report-files'
export const CATEGORIES = [
  { value: 'feedback', label: 'Feedback about my shopping experience', short: 'Feedback' },
  { value: 'order', label: 'A problem with an order', short: 'Order problem', needsOrder: true },
  { value: 'payment', label: 'A payment concern', short: 'Payment concern', needsOrder: true },
  { value: 'product', label: 'A problem with a product', short: 'Product problem' },
  { value: 'farmer', label: 'A concern about a farmer', short: 'Farmer concern' },
]
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.short]))
export const REPORT_STATUSES = ['Pending', 'Under Review', 'Resolved', 'Rejected']

const COLUMNS = 'report_id, buyer_id, category, subject, description, order_id, farmer_id, product_id, attachments, status, admin_reply, replied_at, handled_by, created_at, updated_at'

export async function fetchReports() {
  const { data, error } = await supabase.from('feedback_reports').select(COLUMNS).order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export function checkReport({ category, subject, description, orderId }) {
  const errors = {}
  if (!category) errors.category = 'Choose what your message is about.'
  if (CATEGORIES.find((c) => c.value === category)?.needsOrder && !orderId) errors.order = 'Choose the order this is about.'
  if (subject.trim().length < 3) errors.subject = 'Write a short title (at least 3 characters).'
  else if (subject.trim().length > 100) errors.subject = 'Keep the title under 100 characters.'
  if (description.trim().length < 10) errors.description = 'Tell us what happened (at least 10 characters).'
  else if (description.trim().length > 2000) errors.description = 'Keep it under 2000 characters.'
  return errors
}

export function checkPhoto(file) {
  if (!['image/jpeg', 'image/png'].includes(file.type)) return 'Use JPG or PNG photos.'
  if (file.size > 5 * 1024 * 1024) return 'Each photo must be 5 MB or smaller.'
  return ''
}

export async function uploadReportPhoto(userId, file) {
  const path = `${userId}/report-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${file.type === 'image/png' ? 'png' : 'jpg'}`
  const { error } = await supabase.storage.from(REPORT_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}

export async function removeReportPhotos(paths) {
  if (paths.length) await supabase.storage.from(REPORT_BUCKET).remove(paths)
}

export async function submitReport({ category, subject, description, orderId, attachments }) {
  const { data, error } = await supabase.rpc('submit_report', {
    p_category: category, p_subject: subject.trim(), p_description: description.trim(),
    p_order_id: orderId || null, p_product_id: null, p_attachments: attachments,
  })
  if (error) throw error
  return data
}

export async function photoLink(path) {
  const { data, error } = await supabase.storage.from(REPORT_BUCKET).createSignedUrl(path, 600)
  if (error) throw error
  return data?.signedUrl || ''
}

// ---------- admins ----------
export async function updateReport(reportId, status, reply) {
  const { error } = await supabase.rpc('admin_update_report', { p_report_id: reportId, p_status: status, p_reply: reply?.trim() || null })
  if (error) throw error
}

export async function fetchNotes(reportId) {
  const { data, error } = await supabase.from('report_notes').select('note_id, admin_name, body, created_at').eq('report_id', reportId).order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export async function addNote(reportId, body) {
  const { error } = await supabase.rpc('add_report_note', { p_report_id: reportId, p_body: body.trim() })
  if (error) throw error
}
