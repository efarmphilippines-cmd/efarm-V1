import { supabase } from './supabase'
import { shrinkImage, PRODUCT_PHOTO } from './shrinkImage'

// GCash payment details, payment submissions and e-receipts (needs supabase/11_gcash_receipts.sql).
// Both storage buckets are PRIVATE: files are shown with short-lived signed links, and the
// database decides who may open them (the farmer, buyers of that farmer / of that order, admins).

export const QR_BUCKET = 'gcash-qr'
export const RECEIPT_BUCKET = 'payment-receipts'
export const QR_MAX = 2 * 1024 * 1024
export const RECEIPT_MAX = 5 * 1024 * 1024

// ---------- what the buyer / farmer sees about an order's payment ----------
// 'paid'    → the farmer (or an admin) verified it and marked it Paid
// 'verify'  → GCash, the buyer sent a reference, waiting for the farmer to check it ("For verification")
// 'rejected'→ GCash, the farmer could not find the payment and gave a reason (buyer can send details again)
// 'waiting' → not paid yet, nothing sent
export function paymentState(order) {
  if (order.payment_status === 'Paid') return 'paid'
  if (order.payment_method === 'GCash' && order.gcash_reference && order.order_status !== 'Cancelled') {
    return order.payment_rejected_at ? 'rejected' : 'verify'
  }
  return 'waiting'
}

export const PAYMENT_LABEL = { paid: 'Paid', verify: 'For verification', rejected: 'Not verified', waiting: 'Unpaid' }

// ---------- farmer / admin: the payment was NOT found (needs SQL 12) ----------
export async function rejectPayment(orderId, reason) {
  const { error } = await supabase.rpc('reject_payment', { p_order_id: orderId, p_reason: reason.trim() })
  if (error) throw error
}

export function checkRejectReason(value) {
  const v = value.trim()
  if (v.length < 5) return 'Tell the buyer what to check (at least 5 characters).'
  if (v.length > 300) return 'Keep the reason under 300 characters.'
  return ''
}

// Every payment step of one order, oldest first: submitted, updated, rejected, verified, undone
export async function fetchPaymentEvents(orderId) {
  const { data, error } = await supabase.from('payment_events')
    .select('event_id, kind, actor_id, reference, receipt_path, amount, reason, created_at')
    .eq('order_id', orderId).order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export const EVENT_LABEL = {
  submitted: 'Buyer sent payment details',
  updated: 'Buyer updated payment details',
  rejected: 'Payment not verified',
  verified: 'Payment verified (marked Paid)',
  undone: 'Changed back to Unpaid',
}

// The number buyers should send to: the farmer's GCash number, or (as before) their contact number
export function gcashNumberOf(farmer) {
  return farmer?.gcash_number || farmer?.contact_number || ''
}

// ---------- files ----------
export async function signedUrl(bucket, path, seconds = 3600) {
  if (!path) return ''
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds)
  if (error) throw error
  return data?.signedUrl || ''
}

export function checkQrFile(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Use a JPG, PNG or WEBP image of your GCash QR code.'
  if (file.size > QR_MAX) return 'The QR image must be 2 MB or smaller.'
  return ''
}

// QR codes are uploaded as they are (no shrinking, so they stay sharp enough to scan)
export async function uploadQr(userId, file) {
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type]
  const path = `${userId}/qr-${Date.now()}.${extension}`
  const { error } = await supabase.storage.from(QR_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}

export async function removeFile(bucket, path) {
  if (!path) return
  await supabase.storage.from(bucket).remove([path])
}

// Receipt photo: JPG/JPEG/PNG, made smaller on the phone first (large photos become ≤ about 1 MB)
export async function prepareReceipt(file) {
  if (!['image/jpeg', 'image/png'].includes(file.type)) throw new Error('Use a JPG or PNG photo of your GCash receipt.')
  if (file.size > 25 * 1024 * 1024) throw new Error('This photo is too large. Please choose a smaller one.')
  const small = file.size > 1024 * 1024 ? await shrinkImage(file, PRODUCT_PHOTO) : file
  if (small.size > RECEIPT_MAX) throw new Error('The receipt photo must be 5 MB or smaller.')
  return small
}

export async function uploadReceipt(buyerId, orderId, file) {
  const extension = file.type === 'image/png' ? 'png' : 'jpg'
  const path = `${buyerId}/${orderId}/receipt-${Date.now()}.${extension}`
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}

// ---------- buyer: send payment details (never marks the order paid) ----------
export async function submitPayment(orderId, reference, receiptPath) {
  const { data, error } = await supabase.rpc('submit_payment', { p_order_id: orderId, p_reference: reference, p_receipt_path: receiptPath || null })
  if (error) throw error
  return data
}

export function checkReference(value) {
  const v = value.trim()
  if (!v) return 'Enter the reference number from your GCash receipt.'
  if (!/^[0-9A-Za-z-]{6,30}$/.test(v)) return 'The reference number is 6 to 30 letters or numbers (no spaces).'
  return ''
}

// ---------- e-receipt email ----------
// Calls the eFarm server function (api/send-receipt.js on Vercel) as the logged-in farmer/admin.
// The function sends the email only if the database says the order is Paid and the receipt was not sent yet.
// Returns { status: 'sent' | 'already' | 'failed' | 'unavailable', message }
export const RECEIPT_API = import.meta.env.VITE_RECEIPT_API_URL || '/api/send-receipt'

export async function sendReceipt(orderId) {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    const response = await fetch(RECEIPT_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ order_id: orderId }),
    })
    const body = await response.json().catch(() => ({}))
    if (response.status === 404) return { status: 'unavailable', message: 'The e-receipt service is only available on the live website.' }
    return { status: body.status || (response.ok ? 'sent' : 'failed'), message: body.message || '' }
  } catch {
    return { status: 'unavailable', message: 'The e-receipt service could not be reached. It works on the live website.' }
  }
}

export function receiptLine(order) {
  if (order.payment_status !== 'Paid') return null
  if (order.receipt_email_status === 'sent') return { tone: 'ok', text: 'E-receipt emailed to the buyer.' }
  if (order.receipt_email_status === 'failed') return { tone: 'error', text: `The e-receipt email failed${order.receipt_email_error ? `: ${order.receipt_email_error}` : ''}.` }
  if (order.receipt_email_status === 'sending') return { tone: 'info', text: 'The e-receipt is being sent…' }
  return { tone: 'info', text: 'The e-receipt has not been emailed yet.' }
}
