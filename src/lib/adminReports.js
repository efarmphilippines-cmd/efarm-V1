import { supabase } from './supabase'
import { isSale, saleDate } from './sales'

// Admin records and reports. Everything here is counted from real database rows;
// nothing is estimated or made up. The database only lets admins read all orders.

export const LOW_STOCK = 5 // a listing with this many units or fewer counts as "low stock"

// Calendar date of a timestamp in the Philippines (YYYY-MM-DD), whatever the laptop's time zone is
export function manilaDate(value) {
  return new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
}

export function todayManila() {
  return manilaDate(new Date())
}

// Start date (YYYY-MM-DD) of a named period, or '' for all time
export function periodStart(period, today = todayManila()) {
  const [y, m, d] = today.split('-').map(Number)
  if (period === 'month') return `${today.slice(0, 7)}-01`
  if (period === 'year') return `${y}-01-01`
  if (period === '30days') {
    const start = new Date(Date.UTC(y, m - 1, d - 29))
    return start.toISOString().slice(0, 10)
  }
  return ''
}

export const PERIODS = [
  { value: 'month', label: 'This month' },
  { value: '30days', label: 'Last 30 days' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
]

// Is this timestamp between two YYYY-MM-DD dates (both included, either may be empty)?
export function inRange(value, from, to) {
  const day = manilaDate(value)
  return (!from || day >= from) && (!to || day <= to)
}

// Everything an admin report needs, in one go
export async function fetchAdminData() {
  const [orders, products, categories, profiles, audit] = await Promise.all([
    supabase.from('orders')
      .select('order_id, order_date, total_amount, payment_method, payment_status, gcash_reference, delivery_option, order_status, notes, buyer_id, farmer_id, contact_name, contact_number, contact_email, delivery_address, delivery_instructions, confirmed_at, paid_at, completed_at, cancelled_at, payment_submitted_at, receipt_path, receipt_no, receipt_email_status, payment_rejected_at, payment_reject_reason, payment_verified_by, cancel_reason, payment_due_at, auto_cancelled, refund_amount, refund_reference, refund_recorded_at, order_items ( order_item_id, product_id, quantity, unit_price, subtotal, products ( product_name, unit, image_url ) )')
      .order('order_date', { ascending: false }),
    supabase.from('products').select('product_id, user_id, category_id, product_name, unit, stock, is_active, price, produce_condition, discount_percentage, image_url, created_at, created_by'),
    supabase.from('categories').select('category_id, category_name, slug').order('category_id'),
    supabase.from('profiles').select('user_id, full_name, email, farm_name, farm_location, contact_number, address, user_role, account_status, avatar_url, years_farming, created_at, bio, age, show_age, farm_barangay, farm_city, farm_province, id_document_path, id_document_type, id_submitted_at, verification_note, reviewed_by, reviewed_at').order('created_at', { ascending: false }),
    // Activity log (supabase/10_admin_accounts.sql); an empty list if it is not installed yet
    supabase.from('admin_audit_log').select('log_id, admin_id, admin_name, action, target_id, target_role, target_name, reason, created_at').order('created_at', { ascending: false }).limit(100),
  ])
  const failed = [orders, products, categories, profiles].find((r) => r.error)
  if (failed) throw failed.error
  const newestFirst = (a, b) => (b.order_date ?? b.created_at ?? '').localeCompare(a.order_date ?? a.created_at ?? '')
  return {
    orders: [...orders.data].sort(newestFirst),
    products: products.data,
    categories: categories.data,
    people: Object.fromEntries(profiles.data.map((p) => [p.user_id, p])),
    profiles: [...profiles.data].sort(newestFirst),
    audit: audit.error ? [] : audit.data || [],
  }
}

const money = (n) => Math.round(Number(n) * 100) / 100

// Report numbers for the orders placed in the chosen dates.
// "Sales" = orders that are Completed AND Paid, dated by when they were completed (the same rule as the
// farmer's Sales & Earnings page, lib/sales.js). Unpaid, unfinished or cancelled orders never count.
export function buildReport({ orders, products, categories, people, profiles }, from, to) {
  const picked = orders.filter((o) => inRange(o.order_date, from, to))
  const completed = orders.filter((o) => isSale(o) && inRange(saleDate(o), from, to))
  const notCancelled = picked.filter((o) => o.order_status !== 'Cancelled')

  const byStatus = ['Pending', 'Confirmed', 'Ready', 'OutForDelivery', 'HandedOver', 'Completed', 'Cancelled'].map((status) => {
    const rows = picked.filter((o) => o.order_status === status)
    return { status, count: rows.length, amount: money(rows.reduce((s, o) => s + Number(o.total_amount), 0)) }
  })

  const byPayment = ['COD', 'GCash'].map((method) => {
    const rows = notCancelled.filter((o) => o.payment_method === method)
    const paid = rows.filter((o) => o.payment_status === 'Paid')
    return {
      method,
      label: method === 'COD' ? 'Cash on delivery / pickup' : 'GCash',
      count: rows.length,
      paidCount: paid.length,
      paidAmount: money(paid.reduce((s, o) => s + Number(o.total_amount), 0)),
    }
  })

  // Sales per crop category, from the items of completed orders
  const productById = Object.fromEntries(products.map((p) => [p.product_id, p]))
  const byCategory = categories.map((c) => ({ name: c.category_name, quantity: {}, amount: 0 }))
  const catIndex = Object.fromEntries(categories.map((c, i) => [c.category_id, i]))
  for (const order of completed) {
    for (const item of order.order_items) {
      const product = productById[item.product_id]
      const row = product ? byCategory[catIndex[product.category_id]] : null
      if (!row) continue
      const unit = item.products?.unit ?? product.unit
      row.quantity[unit] = (row.quantity[unit] || 0) + item.quantity
      row.amount = money(row.amount + Number(item.subtotal))
    }
  }

  // Sales per farm (completed orders)
  const farmMap = {}
  for (const order of completed) {
    const farm = farmMap[order.farmer_id] ?? (farmMap[order.farmer_id] = { farmer_id: order.farmer_id, orders: 0, amount: 0 })
    farm.orders += 1
    farm.amount = money(farm.amount + Number(order.total_amount))
  }
  const byFarm = Object.values(farmMap)
    .map((f) => ({ ...f, name: farmLabel(people[f.farmer_id]) }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))

  // Orders per month (all statuses), oldest first
  const monthMap = {}
  for (const order of picked) {
    const month = manilaDate(order.order_date).slice(0, 7)
    monthMap[month] = (monthMap[month] || 0) + 1
  }
  const byMonth = Object.keys(monthMap).sort().map((month) => ({ month, count: monthMap[month] }))

  // Product listings right now (not tied to the dates)
  const lowStock = products
    .filter((p) => p.is_active && p.stock <= LOW_STOCK)
    .sort((a, b) => a.stock - b.stock || a.product_name.localeCompare(b.product_name))
    .map((p) => ({ ...p, farm: farmLabel(people[p.user_id]) }))

  const newUsers = profiles.filter((p) => inRange(p.created_at, from, to))

  return {
    orderCount: picked.length,
    completedCount: completed.length,
    cancelledCount: picked.length - notCancelled.length,
    sales: money(completed.reduce((s, o) => s + Number(o.total_amount), 0)),
    unpaidOpen: money(notCancelled.filter((o) => o.payment_status === 'Unpaid').reduce((s, o) => s + Number(o.total_amount), 0)),
    byStatus,
    byPayment,
    byCategory,
    byFarm,
    byMonth,
    listings: {
      active: products.filter((p) => p.is_active).length,
      hidden: products.filter((p) => !p.is_active).length,
      soldOut: products.filter((p) => p.is_active && p.stock === 0).length,
      low: lowStock.length,
    },
    lowStock,
    newBuyers: newUsers.filter((p) => p.user_role === 'buyer').length,
    newFarmers: newUsers.filter((p) => p.user_role === 'farmer').length,
  }
}

export function farmLabel(person) {
  if (!person) return 'Unknown farm'
  return person.farm_name ? `${person.farm_name} (${person.full_name})` : person.full_name
}

// "12 kg, 3 sack"
export function quantityText(quantity) {
  const parts = Object.entries(quantity).map(([unit, n]) => `${n} ${unit}`)
  return parts.length ? parts.join(', ') : '—'
}

// Turns rows into CSV text that Excel opens. Cells that start with = + - @ are
// prefixed with ' so a spreadsheet never runs them as formulas.
export function toCsv(header, rows) {
  const cell = (value) => {
    let text = value == null ? '' : String(value)
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}

// Saves text as a file in the browser's Downloads folder
export function downloadText(filename, text) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- Periods used by the admin Dashboard and Reports ----------

const DAY = 864e5
function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1
}

export const RANGES = [
  { value: '7days', label: 'Last 7 days' },
  { value: '30days', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This year' },
]

// The chosen period and the period of the same length just before it (for "vs previous period")
export function rangeDates(value, today = todayManila()) {
  let from = today
  if (value === '7days') from = addDays(today, -6)
  else if (value === '30days') from = addDays(today, -29)
  else if (value === 'month') from = `${today.slice(0, 7)}-01`
  else if (value === 'year') from = `${today.slice(0, 4)}-01-01`
  const days = daysBetween(from, today)
  return { from, to: today, days, prevFrom: addDays(from, -days), prevTo: addDays(from, -1) }
}

// "Sep 23, 2026 - Sep 30, 2026"
export function rangeLabel({ from, to }) {
  const f = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  return from === to ? f(from) : `${f(from)} - ${f(to)}`
}

// Percent change from the previous period, or null when there is nothing to compare with
export function change(now, before) {
  if (!before) return null
  return Math.round(((now - before) / before) * 100)
}

// Sales of Completed orders per day (or per month for long periods), for the line charts
export function salesSeries(orders, from, to) {
  const days = daysBetween(from, to)
  const byMonth = days > 62
  const keys = []
  if (byMonth) {
    let key = from.slice(0, 7)
    while (key <= to.slice(0, 7)) {
      keys.push(key)
      const [y, m] = key.split('-').map(Number)
      key = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
    }
  } else {
    for (let i = 0; i < days; i++) keys.push(addDays(from, i))
  }
  const totals = Object.fromEntries(keys.map((k) => [k, 0]))
  for (const o of orders) {
    if (!isSale(o)) continue
    const day = manilaDate(saleDate(o))
    if (day < from || day > to) continue
    const key = byMonth ? day.slice(0, 7) : day
    totals[key] = money(totals[key] + Number(o.total_amount))
  }
  return keys.map((key) => ({
    key,
    label: byMonth
      ? new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', timeZone: 'UTC' })
      : new Date(`${key}T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
    value: totals[key],
  }))
}

// Initials for avatar circles: "Juan Dela Cruz" -> "JD"
export function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
}

export function shortDate(value) {
  return new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })
}

export const CATEGORY_IMAGES = {
  palay: '/images/home/cat-rice.png',
  monggo: '/images/home/cat-mungbeans.png',
  mani: '/images/home/cat-peanuts.png',
  mais: '/images/home/cat-corn.png',
}
export const CATEGORY_LABELS = { palay: 'Rice (Palay)', monggo: 'Mung Beans (Monggo)', mani: 'Peanuts (Mani)', mais: 'Corn (Mais)' }

// Simple stock label used by Inventory and Products
export function stockStatus(stock) {
  if (stock <= 0) return { key: 'out', label: 'Out of Stock' }
  if (stock <= LOW_STOCK) return { key: 'low', label: 'Low Stock' }
  return { key: 'in', label: 'In Stock' }
}
