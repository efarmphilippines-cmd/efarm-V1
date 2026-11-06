import { supabase } from './supabase'
import { orderNumber } from './orders'

// Farmer-side helpers (needs supabase/09_farmer_profile_notifications.sql).
// Every number and event here is computed from REAL rows: the farmer's own orders and products.

// ---------- Crops I Grow (farmer_crops table; the database only lets a farmer touch their own rows) ----------
export const MAX_CROPS = 12
export const CROP_NAME_MAX = 60
export const CROP_DESC_MAX = 200

export async function fetchMyCrops() {
  const { data, error } = await supabase
    .from('farmer_crops')
    .select('crop_id, crop_name, description, sort_order')
    .order('sort_order')
  if (error) throw error
  return data || []
}

export async function addCrop({ crop_name, description, sort_order }) {
  const { data, error } = await supabase
    .from('farmer_crops')
    .insert({ crop_name: crop_name.trim(), description: description.trim() || null, sort_order })
    .select('crop_id')
  if (error) throw cropError(error)
  return data
}

export async function updateCrop(cropId, { crop_name, description }) {
  const { error } = await supabase
    .from('farmer_crops')
    .update({ crop_name: crop_name.trim(), description: description.trim() || null })
    .eq('crop_id', cropId)
  if (error) throw cropError(error)
}

export async function deleteCrop(cropId) {
  const { error } = await supabase.from('farmer_crops').delete().eq('crop_id', cropId)
  if (error) throw error
}

function cropError(error) {
  if (error.code === '23505' || /farmer_crops_one_name/.test(error.message)) return new Error('You already listed this crop.')
  return error
}

export function checkCrop(name, description) {
  const found = {}
  const n = name.trim()
  if (n.length < 2) found.crop_name = 'Enter the crop name (at least 2 letters).'
  else if (n.length > CROP_NAME_MAX) found.crop_name = `Keep the crop name to ${CROP_NAME_MAX} characters.`
  if (description.trim().length > CROP_DESC_MAX) found.description = `Keep the description to ${CROP_DESC_MAX} characters.`
  return found
}

// ---------- Public profile ----------
export async function fetchFarmerPublicProfile(farmerId) {
  const { data, error } = await supabase.rpc('farmer_public_profile', { p_farmer: farmerId })
  if (error) throw error
  return data // null when the farmer does not exist or is not approved
}

// General farm area: "Brgy. Binday, San Fabian, Pangasinan" (never a house address)
export function farmArea(p) {
  if (!p) return ''
  const barangay = (p.farm_barangay || '').trim()
  const parts = [barangay ? (/^(brgy|barangay)\b/i.test(barangay) ? barangay : `Brgy. ${barangay}`) : '', p.farm_city, p.farm_province]
  return parts.map((x) => (x || '').trim()).filter(Boolean).join(', ')
}

export function yearsLabel(years) {
  if (years == null || years === '') return ''
  const n = Number(years)
  if (n === 0) return 'Less than a year of farming experience'
  return `${n} ${n === 1 ? 'year' : 'years'} of farming experience`
}

export function checkAge(value) {
  if (value === '' || value == null) return ''
  if (!/^\d+$/.test(String(value).trim())) return 'Enter your age as a whole number.'
  const n = Number(value)
  if (n < 18 || n > 100) return 'Enter an age from 18 to 100.'
  return ''
}

export function checkYears(value) {
  if (value === '' || value == null) return ''
  if (!/^\d+$/.test(String(value).trim())) return 'Enter a whole number (0 or more).'
  if (Number(value) > 80) return 'Enter a number from 0 to 80.'
  return ''
}

// ---------- Dashboard ----------
// Summary numbers from the farmer's own orders and products.
// "Completed sales" = the totals of orders the farmer marked Completed (one order = one farm, so it is all theirs).
export function farmerStats(orders, products) {
  const count = (status) => orders.filter((o) => o.order_status === status).length
  const completed = orders.filter((o) => o.order_status === 'Completed')
  return {
    totalProducts: products.length,
    activeProducts: products.filter((p) => p.is_active).length,
    soldOut: products.filter((p) => p.is_active && p.stock === 0).length,
    pending: count('Pending'),
    confirmed: count('Confirmed'),
    ready: count('Ready'),
    completed: completed.length,
    cancelled: count('Cancelled'),
    sales: completed.reduce((sum, o) => sum + Number(o.total_amount), 0),
    salesPaid: completed.filter((o) => o.payment_status === 'Paid').reduce((sum, o) => sum + Number(o.total_amount), 0),
    toCollect: orders.filter((o) => o.order_status !== 'Cancelled' && o.payment_status === 'Unpaid' && o.order_status !== 'Pending').length,
  }
}

// Recent activity: only events with a recorded time (order placed, confirmed, paid, completed, cancelled,
// GCash reference received, product added). Events without a saved time are left out, never guessed.
export function recentActivity(orders, products, notes = [], limit = 8) {
  const events = []
  for (const o of orders) {
    const no = orderNumber(o.order_id)
    events.push({ key: `p${o.order_id}`, kind: 'new', at: o.order_date, text: `New order ${no} received`, orderId: o.order_id })
    if (o.confirmed_at) events.push({ key: `c${o.order_id}`, kind: 'confirmed', at: o.confirmed_at, text: `Order ${no} confirmed`, orderId: o.order_id })
    if (o.paid_at && o.payment_status === 'Paid') events.push({ key: `$${o.order_id}`, kind: 'paid', at: o.paid_at, text: `Payment for ${no} marked as paid`, orderId: o.order_id })
    if (o.completed_at) events.push({ key: `d${o.order_id}`, kind: 'completed', at: o.completed_at, text: `Order ${no} completed`, orderId: o.order_id })
    if (o.cancelled_at) events.push({ key: `x${o.order_id}`, kind: 'cancelled', at: o.cancelled_at, text: `Order ${no} cancelled`, orderId: o.order_id })
  }
  for (const n of notes) {
    if (n.kind === 'gcash_reference') events.push({ key: `g${n.notification_id}`, kind: 'gcash', at: n.created_at, text: `GCash reference received for ${orderNumber(n.order_id)}`, orderId: n.order_id })
  }
  for (const p of products) {
    if (p.created_at) events.push({ key: `a${p.product_id}`, kind: 'product', at: p.created_at, text: `Product added: ${p.product_name}` })
  }
  return events.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit)
}
