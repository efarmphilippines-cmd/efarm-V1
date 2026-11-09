import { supabase } from './supabase'

// Orders: all business rules (prices, stock, who may change what) run inside the database.

const ORDER_COLUMNS =
  'order_id, order_date, total_amount, payment_method, payment_status, gcash_reference, delivery_option, ' +
  'order_status, notes, buyer_id, farmer_id, ' +
  'contact_name, contact_number, contact_email, delivery_address, delivery_lat, delivery_lng, delivery_instructions, ' +
  'confirmed_at, paid_at, completed_at, cancelled_at, ' + // needs supabase/08_profile_pin_order_times.sql
  'payment_submitted_at, receipt_path, receipt_no, receipt_email_status, receipt_emailed_at, receipt_email_error, ' + // needs 11_gcash_receipts.sql
  'payment_verified_by, payment_rejected_at, payment_reject_reason, cancel_reason, ' + // needs 12_payment_review_notifications.sql
  'ready_at, policy_version, ' + // needs 14_pickup_ready_policy.sql
  'out_for_delivery_at, handed_over_at, handed_over_by, received_at, auto_completed, ' + // needs 16_order_tracking.sql
  'payment_due_at, auto_cancelled, refund_amount, refund_reference, refund_recorded_at, ' + // needs 19_cancellation_rules.sql
  'order_items ( order_item_id, product_id, quantity, unit_price, subtotal, products ( product_name, unit, image_url ) )'

// How each delivery option is shown. The database keeps the stored value 'Farmer delivery'
// (older orders and reports use it); people see "Door-to-Door Delivery".
export const DELIVERY_LABEL = { Pickup: 'Pick Up at the Farm', 'Farmer delivery': 'Door-to-Door Delivery' }
export const DOOR_TO_DOOR = 'Farmer delivery'

// Sends the cart to the database. Returns the new order numbers (one per farm).
// Only product ids and quantities are sent: prices are taken from the database.
// contact / delivery: the details used for THIS order (needs supabase/07_consumer_delivery.sql).
// policyVersion: the Cancellation Policy version the buyer ticked (SQL 14: required by the database)
export async function placeOrder({ items, paymentMethod, deliveryOption, notes, contact = {}, delivery = {}, policyVersion }) {
  const doorToDoor = deliveryOption === DOOR_TO_DOOR
  const { data, error } = await supabase.rpc('place_order_ack', {
    p_policy_version: policyVersion ?? null,
    p_items: items.map((item) => ({ product_id: item.id, quantity: item.quantity })),
    p_payment_method: paymentMethod,
    p_delivery_option: deliveryOption,
    p_notes: notes || null,
    p_contact_name: contact.name || null,
    p_contact_number: contact.number || null,
    p_contact_email: contact.email || null,
    p_delivery_address: doorToDoor ? delivery.address || null : null,
    p_delivery_lat: doorToDoor && delivery.pin ? Number(delivery.pin.lat.toFixed(6)) : null,
    p_delivery_lng: doorToDoor && delivery.pin ? Number(delivery.pin.lng.toFixed(6)) : null,
    p_delivery_instructions: doorToDoor ? delivery.instructions || null : null,
  })
  if (error) throw error
  // A function that returns a list of numbers comes back as [12, 13] (or [{place_order: 12}] in some versions)
  return (data || []).map((row) => (typeof row === 'object' ? Object.values(row)[0] : row))
}

// ---------- site texts (SQL 14): the Cancellation Policy ----------
export const POLICY_KEY = 'cancellation_policy'
export async function fetchSiteText(key = POLICY_KEY) {
  const { data, error } = await supabase.from('site_content').select('content_key, title, body, version, updated_at').eq('content_key', key).maybeSingle()
  if (error) throw error
  return data
}

export async function saveSiteText(key, title, body) {
  const { data, error } = await supabase.rpc('update_site_content', { p_key: key, p_title: title, p_body: body })
  if (error) throw error
  return data
}

// One order (the database only returns it to its buyer, its farmer or an admin)
export async function fetchOrder(id) {
  const { data, error } = await supabase.from('orders').select(ORDER_COLUMNS).eq('order_id', id).maybeSingle()
  if (error) throw error
  return data
}

// Consumer-friendly words for the stored statuses (the stored values are not changed)
export const STATUS_TEXT = {
  Pending: 'Pending',
  Confirmed: 'Confirmed',
  Ready: 'Ready for pick-up', // SQL 14 (pick-up orders only)
  OutForDelivery: 'Out for delivery', // SQL 16 (delivery orders only)
  HandedOver: 'Delivered / picked up', // SQL 16: the buyer confirms receipt next
  Completed: 'Completed',
  Cancelled: 'Cancelled',
}
export const STATUS_HINT = {
  Pending: 'Waiting for the farmer to confirm',
  Confirmed: 'The farmer accepted your order',
  Ready: 'Your order is ready. Arrange the pick-up time with the farm',
  OutForDelivery: 'Your order is on the way',
  HandedOver: 'Please confirm that you received your order',
  Completed: 'Picked up or delivered',
  Cancelled: 'This order was cancelled',
}

export function paymentLabel(order) {
  if (order.payment_method === 'GCash') return 'GCash'
  return order.delivery_option === 'Pickup' ? 'Cash on Pickup' : 'Cash on Delivery'
}

export async function fetchOrdersByIds(ids) {
  const { data, error } = await supabase.from('orders').select(ORDER_COLUMNS).in('order_id', ids).order('order_id')
  if (error) throw error
  return data
}

// Names and contact numbers of the other side of the buyer's orders
// (the database only allows this when the two share an order)
export async function fetchPeople(userIds) {
  if (userIds.length === 0) return {}
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, full_name, farm_name, farm_location, contact_number, address, gcash_number, gcash_name, gcash_qr_path')
    .in('user_id', userIds)
  if (error) throw error
  return Object.fromEntries(data.map((person) => [person.user_id, person]))
}

export async function setGcashReference(orderId, reference) {
  const { error } = await supabase.rpc('set_gcash_reference', { p_order_id: orderId, p_reference: reference.trim() })
  if (error) throw error
}

export function orderNumber(id) {
  return `EF-${String(id).padStart(5, '0')}`
}

export function formatDateTime(value) {
  return new Date(value).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function formatDate(value) {
  if (!value) return ''
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
}

// The logged-in user's orders: as buyer (role 'buyer') or as the farm that received them (role 'farmer')
export async function fetchMyOrders(role, userId) {
  const column = role === 'farmer' ? 'farmer_id' : 'buyer_id'
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_COLUMNS)
    .eq(column, userId)
    .order('order_date', { ascending: false })
  if (error) throw error
  return data
}

// Moves an order to a new status. The database decides who may make which move:
// farmer: Pending -> Confirmed -> Completed, or cancel; buyer: cancel while Pending.
export async function updateOrderStatus(orderId, status) {
  const { error } = await supabase.rpc('update_order_status', { p_order_id: orderId, p_status: status })
  if (error) throw error
}

// Statuses that are still "open" (not finished, not cancelled)
export const OPEN_STATUSES = ['Pending', 'Confirmed', 'Ready', 'OutForDelivery', 'HandedOver']
export const tabLabel = (name) => (name === 'All' ? 'All Orders' : STATUS_TEXT[name] ?? name)

// Buyer: "Confirm Order Received" (SQL 16) — only after the farmer marked it delivered / picked up
export async function confirmReceived(orderId) {
  const { error } = await supabase.rpc('confirm_received', { p_order_id: orderId })
  if (error) throw error
}

// Cancel with an optional reason (needs SQL 12). The same status rules apply as update_order_status:
// buyers only while Pending; the farmer or an admin while Pending or Confirmed.
export async function cancelOrder(orderId, reason) {
  const { error } = await supabase.rpc('cancel_order', { p_order_id: orderId, p_reason: reason?.trim() || null })
  if (error) throw error
}

// Farmer (or admin) records that the cash / GCash payment was received
export async function setPaymentStatus(orderId, status) {
  const { error } = await supabase.rpc('set_payment_status', { p_order_id: orderId, p_status: status })
  if (error) throw error
}

export const ORDER_FILTERS = ['All', 'Pending', 'Confirmed', 'Ready', 'OutForDelivery', 'HandedOver', 'Completed', 'Cancelled']
