// Sales and Earnings for ONE farmer, worked out from that farmer's own orders.
// The database only returns a farmer's own orders (row-level security), so nobody can see another
// farmer's sales. Rules (approved plan, decision D3 = gross sales only):
//   * A SALE = an order that is Completed AND Paid (payment verified by the farmer / an admin).
//   * Pending, unpaid or cancelled orders are never counted as sales.
//   * eFarm does not record the farmer's costs, so these are GROSS sales, never called "profit".
//   * The date of a sale = when the order was completed (or paid, for older orders without that time).

const MANILA = 'Asia/Manila'
const dayKey = (value) => new Date(value).toLocaleDateString('en-CA', { timeZone: MANILA }) // YYYY-MM-DD

export const isSale = (o) => o.order_status === 'Completed' && o.payment_status === 'Paid'
export const saleDate = (o) => o.completed_at || o.paid_at || o.order_date
const amount = (list) => Math.round(list.reduce((s, o) => s + Number(o.total_amount), 0) * 100) / 100

// Units sold, kept per unit (kg and sacks are not added together)
export function unitsSold(orders) {
  const per = {}
  for (const o of orders) for (const i of o.order_items || []) {
    const unit = i.products?.unit || 'unit'
    per[unit] = (per[unit] || 0) + Number(i.quantity)
  }
  return per
}

export function unitsText(per) {
  const parts = Object.entries(per).sort((a, b) => b[1] - a[1]).map(([u, q]) => `${q.toLocaleString('en-PH')} ${u}${q === 1 || u === 'kg' ? '' : 's'}`)
  return parts.length ? parts.join(' · ') : '0'
}

export function salesSummary(orders) {
  const live = orders.filter((o) => o.order_status !== 'Cancelled')
  const sales = orders.filter(isSale)
  const verified = live.filter((o) => o.payment_status === 'Paid')
  const pendingPay = live.filter((o) => o.payment_status === 'Unpaid')
  const completed = orders.filter((o) => o.order_status === 'Completed')
  return {
    grossSales: amount(sales),                       // Completed + Paid
    salesCount: sales.length,
    completedOrders: completed.length,
    completedUnpaid: completed.filter((o) => o.payment_status !== 'Paid').length,
    units: unitsSold(sales),
    verifiedAmount: amount(verified),                // payment verified (any open or completed order)
    verifiedCount: verified.length,
    pendingAmount: amount(pendingPay),               // not yet paid / waiting for verification
    pendingCount: pendingPay.length,
    forVerification: pendingPay.filter((o) => o.payment_method === 'GCash' && o.gcash_reference && !o.payment_rejected_at).length,
  }
}

// Sales grouped by day / week / month / year (Manila time). Returns the last `count` periods, oldest first,
// including periods with no sales (so the chart shows real gaps).
export function salesByPeriod(orders, period, now = new Date(), count) {
  const sales = orders.filter(isSale)
  const n = count ?? { day: 14, week: 12, month: 12, year: 5 }[period]
  const today = new Date(`${dayKey(now)}T00:00:00Z`)
  const keyOf = (date) => {
    const d = new Date(`${dayKey(date)}T00:00:00Z`)
    if (period === 'day') return dayKey(d)
    if (period === 'month') return dayKey(d).slice(0, 7)
    if (period === 'year') return dayKey(d).slice(0, 4)
    const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5) // week starts Monday
    return dayKey(monday)
  }
  const buckets = []
  for (let i = n - 1; i >= 0; i -= 1) {
    let d
    if (period === 'day') d = new Date(today.getTime() - i * 864e5)
    else if (period === 'week') d = new Date(today.getTime() - i * 7 * 864e5)
    else if (period === 'month') { d = new Date(today); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i) }
    else { d = new Date(today); d.setUTCMonth(0, 1); d.setUTCFullYear(d.getUTCFullYear() - i) }
    const key = keyOf(d)
    if (!buckets.some((b) => b.key === key)) buckets.push({ key, label: periodLabel(key, period), total: 0, orders: 0 })
  }
  for (const o of sales) {
    const b = buckets.find((x) => x.key === keyOf(saleDate(o)))
    if (b) { b.total = Math.round((b.total + Number(o.total_amount)) * 100) / 100; b.orders += 1 }
  }
  return buckets
}

function periodLabel(key, period) {
  if (period === 'year') return key
  if (period === 'month') return new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', year: '2-digit', timeZone: MANILA })
  const d = new Date(`${key}T00:00:00Z`)
  const short = d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: MANILA })
  return period === 'week' ? `Wk ${short}` : short
}

// Best-selling products (sales only)
export function salesByProduct(orders) {
  const map = {}
  for (const o of orders.filter(isSale)) for (const i of o.order_items || []) {
    const name = i.products?.product_name || 'Product'
    const key = `${name}|${i.products?.unit || ''}`
    map[key] = map[key] || { name, unit: i.products?.unit || '', quantity: 0, total: 0, orders: new Set() }
    map[key].quantity += Number(i.quantity)
    map[key].total = Math.round((map[key].total + Number(i.subtotal)) * 100) / 100
    map[key].orders.add(o.order_id)
  }
  return Object.values(map).map((r) => ({ ...r, orders: r.orders.size })).sort((a, b) => b.total - a.total)
}

// The time span a period view covers (same spans as salesByPeriod): its first day, Manila time
export function periodStart(period, now = new Date()) {
  const first = salesByPeriod([], period, now)[0]?.key
  if (!first) return null
  if (period === 'month') return `${first}-01`
  if (period === 'year') return `${first}-01-01`
  return first
}

// Sales (completed AND paid) inside that span
export function salesInPeriod(orders, period, now = new Date()) {
  const start = periodStart(period, now)
  return orders.filter((o) => isSale(o) && dayKey(saleDate(o)) >= start)
}
