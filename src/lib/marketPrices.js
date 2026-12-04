import { supabase } from './supabase'
import { suggestPrice } from './pricing'

// LEGACY: market prices typed in by an admin (decision D6), kept for records on Admin › Market Prices.
// Since v37 the Predictive Pricing Advisor uses PSA farmgate prices + tested forecasts (lib/priceForecasts.js).
// Market prices entered by the Admin (decision D6), always with a source.
// The Predictive Pricing Advisor is RULE-BASED, not AI (Delimitation 3):
//   suggested price = latest market average x demand factor x supply factor

const COLUMNS =
  'market_price_id, category_id, market_average_price, unit, location, date_recorded, demand_level, supply_level, ' +
  'source, is_demo, created_at, categories ( category_name, slug )'

export const LEVELS = ['Low', 'Medium', 'High']

export async function fetchMarketPrices() {
  const { data, error } = await supabase
    .from('market_prices')
    .select(COLUMNS)
    .order('date_recorded', { ascending: true })
    .order('market_price_id', { ascending: true })
  if (error) throw error
  return data.map((row) => ({ ...row, market_average_price: Number(row.market_average_price) }))
}

// The most recent record for one crop (by category slug or id), or null
export function latestFor(rows, { slug, categoryId }) {
  const list = rows.filter((r) => (slug ? r.categories?.slug === slug : r.category_id === categoryId))
  return list.length ? list[list.length - 1] : null
}

// Suggested price from a market price record (null if there is none)
export function suggestionFrom(record) {
  if (!record) return null
  return { ...suggestPrice(record.market_average_price, record.demand_level, record.supply_level), record }
}

// Points for the chart.
//   weekly : each recorded price in the last 8 weeks (same-day records are averaged)
//   monthly: the average of each month, last 6 months that have data
export function chartPoints(rows, slug, period) {
  const all = rows.filter((r) => r.categories?.slug === slug)
  if (all.length === 0) return []
  // Only compare prices with the same unit as the latest record (per kg with per kg)
  const unit = all[all.length - 1].unit
  const list = all.filter((r) => r.unit === unit)

  const groups = new Map()
  if (period === 'weekly') {
    const latest = new Date(`${list[list.length - 1].date_recorded}T00:00:00`)
    const cutoff = new Date(latest)
    cutoff.setDate(cutoff.getDate() - 56)
    for (const r of list) {
      if (new Date(`${r.date_recorded}T00:00:00`) < cutoff) continue
      const key = r.date_recorded
      groups.set(key, [...(groups.get(key) || []), r.market_average_price])
    }
  } else {
    for (const r of list) {
      const key = `${r.date_recorded.slice(0, 7)}-15` // middle of the month, for the label
      groups.set(key, [...(groups.get(key) || []), r.market_average_price])
    }
  }
  const points = [...groups.entries()].map(([date, prices]) => ({
    date,
    price: Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 100) / 100,
  }))
  return period === 'weekly' ? points.slice(-8) : points.slice(-6)
}

export function todayISO() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}
