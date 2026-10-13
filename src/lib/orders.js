import { supabase } from './supabase'

// Orders: all business rules (prices, stock, who may change what) run inside the database.

const ORDER_COLUMNS =
  'order_id, order_date, total_amount, payment_method, payment_status, gcash_reference, delivery_option, ' +
  'order_status, notes, buyer_id, farmer_id, ' +
  'order_items ( order_item_id, product_id, quantity, unit_price, subtotal, products ( product_name, unit, image_url ) )'

// Sends the cart to the database. Returns the new order numbers (one per farm).
// Only product ids and quantities are sent: prices are taken from the database.
export async function placeOrder({ items, paymentMethod, deliveryOption, notes }) {
  const { data, error } = await supabase.rpc('place_order', {
    p_items: items.map((item) => ({ product_id: item.id, quantity: item.quantity })),
    p_payment_method: paymentMethod,
    p_delivery_option: deliveryOption,
    p_gcash_reference: null,
    p_notes: notes || null,
  })
  if (error) throw error
  // A function that returns a list of numbers comes back as [12, 13] (or [{place_order: 12}] in some versions)
  return (data || []).map((row) => (typeof row === 'object' ? Object.values(row)[0] : row))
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
    .select('user_id, full_name, farm_name, farm_location, contact_number, address')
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

// Farmer (or admin) records that the cash / GCash payment was received
export async function setPaymentStatus(orderId, status) {
  const { error } = await supabase.rpc('set_payment_status', { p_order_id: orderId, p_status: status })
  if (error) throw error
}

export const ORDER_FILTERS = ['All', 'Pending', 'Confirmed', 'Completed', 'Cancelled']
