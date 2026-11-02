// Finds an address on the map with OpenStreetMap's free Nominatim service (no API key).
// Nominatim's rules: at most 1 search per second and no search-as-you-type,
// so eFarm only searches when the buyer presses "Find on map".
// A result is only a SUGGESTION: the buyer must check the pin and confirm it.
import { addressSearches } from './address'

const ENDPOINT = 'https://nominatim.openstreetmap.org/search'
let lastSearch = 0

async function search(text) {
  const wait = 1100 - (Date.now() - lastSearch)
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
  lastSearch = Date.now()
  const params = new URLSearchParams({ q: text, format: 'jsonv2', limit: '1', countrycodes: 'ph', addressdetails: '0' })
  const response = await fetch(`${ENDPOINT}?${params}`, { headers: { Accept: 'application/json', 'Accept-Language': 'en' } })
  if (!response.ok) throw new Error(`Map search is unavailable right now (${response.status}).`)
  const rows = await response.json()
  if (!Array.isArray(rows) || rows.length === 0) return null
  const lat = Number(rows[0].lat)
  const lng = Number(rows[0].lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return { lat, lng, label: rows[0].display_name || text }
}

// → { lat, lng, label, precision: 'street' | 'area' } or null when nothing was found
export async function findAddress(parts) {
  for (const attempt of addressSearches(parts)) {
    const found = await search(attempt.text)
    if (found) return { ...found, precision: attempt.precision }
  }
  return null
}

export function mapLink(lat, lng) {
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`
}
