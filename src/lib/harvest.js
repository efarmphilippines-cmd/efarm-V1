import { fetchMarketplaceProducts } from './products'
import { todayISO } from './marketPrices'

// Harvest Season Tracker (SO5): built from the expected harvest dates that farmers
// enter for their products. Only active products of approved farmers are included.

const DAY = 24 * 60 * 60 * 1000
export const SOON_DAYS = 30 // "Coming soon" = harvest starts within 30 days

// Dates are handled as plain calendar days (UTC math) so time zones never shift them by a day
function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function addDays(iso, days) {
  const d = toDate(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// Status of one harvest window compared with today
export function harvestStatus(start, end, today = todayISO()) {
  // If the farmer gave only one date, assume a two-week harvest window around it
  const from = start || addDays(end, -14)
  const to = end || addDays(start, 14)
  if (today > to) return { key: 'done', label: 'Harvest finished', from, to }
  if (today >= from) return { key: 'now', label: 'Harvesting now', from, to }
  const days = Math.round((toDate(from) - toDate(today)) / DAY)
  if (days <= SOON_DAYS) return { key: 'soon', label: days === 1 ? 'Starts tomorrow' : `In ${days} days`, days, from, to }
  return { key: 'later', label: `In ${days} days`, days, from, to }
}

const ORDER = { now: 0, soon: 1, later: 2 }

// Products with harvest dates, sorted: harvesting now, coming soon, later (finished ones left out)
export async function fetchHarvestItems() {
  const products = await fetchMarketplaceProducts()
  const today = todayISO()
  return products
    .filter((p) => p.harvestStart || p.harvestEnd)
    .map((p) => ({ ...p, status: harvestStatus(p.harvestStart, p.harvestEnd, today) }))
    .filter((p) => p.status.key !== 'done')
    .sort((a, b) => ORDER[a.status.key] - ORDER[b.status.key] || a.status.from.localeCompare(b.status.from))
}
