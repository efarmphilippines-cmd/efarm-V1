// Mapbox: address search (Geocoding API v6) and the map token.
//
// The token comes from .env.local / Vercel (never typed into the code):
//   VITE_MAPBOX_ACCESS_TOKEN = your PUBLIC Mapbox token (starts with "pk.")
// Public tokens are made for websites. In your Mapbox account, limit the token to your
// own web addresses (URL restrictions) so nobody else can use it.
// A SECRET token ("sk.") must never be in a website: we refuse to use one.
import { composeAddress } from './address'

const RAW_TOKEN = (import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || '').trim()

export const MAPBOX_TOKEN = RAW_TOKEN.startsWith('pk.') ? RAW_TOKEN : ''
// '' = OK, 'missing' = no token yet, 'secret' = a secret token was pasted by mistake
export const mapboxProblem = MAPBOX_TOKEN ? '' : RAW_TOKEN.startsWith('sk.') ? 'secret' : 'missing'
if (mapboxProblem === 'secret') {
  console.error('VITE_MAPBOX_ACCESS_TOKEN is a SECRET Mapbox token (sk.). Use a public token (pk.) and delete/rotate the secret one in your Mapbox account.')
}

const ENDPOINT = 'https://api.mapbox.com/search/geocode/v6/forward'

// How exact a result is, from Mapbox's feature_type
const PRECISION = {
  address: { level: 'exact', label: 'House or building', zoom: 17.5 },
  street: { level: 'street', label: 'Street', zoom: 16.5 },
  block: { level: 'street', label: 'Street block', zoom: 16.5 },
  secondary_address: { level: 'exact', label: 'Building unit', zoom: 17.5 },
  neighborhood: { level: 'area', label: 'Barangay / area', zoom: 15 },
  locality: { level: 'area', label: 'Barangay / area', zoom: 15 },
  place: { level: 'city', label: 'City / municipality only', zoom: 13 },
  district: { level: 'province', label: 'District only', zoom: 11 },
  postcode: { level: 'city', label: 'ZIP code area only', zoom: 13 },
  region: { level: 'province', label: 'Province / region only', zoom: 9 },
}

// "City of San Fernando" / "San Fernando City" / "Pangasinan" → comparable words
export function looseName(value) {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // ñ → n, é → e
    .replace(/\b(city of|municipality of|province of|city|municipality|province|brgy\.?|barangay)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function mentions(text, name) {
  const want = looseName(name)
  return Boolean(want) && looseName(text).includes(want)
}

async function forward(text, signal) {
  const params = new URLSearchParams({
    q: text,
    country: 'ph', // Philippine addresses only
    language: 'en',
    limit: '6',
    autocomplete: 'false', // we search only when the buyer presses the button
    access_token: MAPBOX_TOKEN,
  })
  const response = await fetch(`${ENDPOINT}?${params}`, { signal })
  if (response.status === 401 || response.status === 403) throw new Error('The Mapbox token was refused. Check VITE_MAPBOX_ACCESS_TOKEN and its URL restrictions.')
  if (response.status === 429) throw new Error('Too many map searches right now. Please wait a moment and try again.')
  if (!response.ok) throw new Error(`Map search is unavailable right now (${response.status}).`)
  const json = await response.json()
  return Array.isArray(json.features) ? json.features : []
}

// Turns one Mapbox result into what the page needs, or null if it is clearly somewhere else
function toResult(feature, parts) {
  const props = feature.properties || {}
  const lng = Number(props.coordinates?.longitude ?? feature.geometry?.coordinates?.[0])
  const lat = Number(props.coordinates?.latitude ?? feature.geometry?.coordinates?.[1])
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const type = props.feature_type
  const info = PRECISION[type]
  if (!info) return null
  const text = [props.full_address, props.name, props.place_formatted].filter(Boolean).join(', ')

  // Must be in the city/municipality the buyer typed (or, for province-level results, the province)
  const inCity = mentions(text, parts.city)
  const inProvince = mentions(text, parts.province)
  if (!inCity && !(info.level === 'province' && inProvince)) return null

  let precision = info
  // A barangay result whose name is not the barangay the buyer typed is only "near"
  if (info.level === 'area' && parts.barangay && !mentions(props.name, parts.barangay)) {
    precision = { ...info, label: 'Nearby area (not your barangay)' }
  }
  const accuracy = props.coordinates?.accuracy // rooftop, parcel, point, interpolated, approximate, intersection

  return {
    id: props.mapbox_id || `${lat},${lng}`,
    lat,
    lng,
    label: props.full_address || [props.name, props.place_formatted].filter(Boolean).join(', '),
    type,
    level: precision.level,
    precisionLabel: precision.label + (accuracy && info.level === 'exact' && accuracy !== 'rooftop' ? ` (${accuracy})` : ''),
    zoom: precision.zoom,
    provinceMatches: inProvince,
  }
}

const ORDER = { exact: 0, street: 1, area: 2, city: 3, province: 4 }

// Searches the full address first; if nothing in the right town is found, tries "barangay, town, province".
// → list of results (most exact first). An empty list means "not found".
export async function searchAddress(parts, signal) {
  if (!MAPBOX_TOKEN) throw new Error('missing-token')
  const clean = (v) => (v || '').trim()
  const town = [clean(parts.barangay), clean(parts.city), clean(parts.province)].filter(Boolean).join(', ')
  const full = `${composeAddress({ ...parts, details: '' })}, Philippines`
  const attempts = [full]
  if (clean(parts.street) || clean(parts.house)) attempts.push(`${town}, Philippines`)

  const seen = new Map()
  for (const text of attempts) {
    const features = await forward(text, signal)
    for (const feature of features) {
      const result = toResult(feature, parts)
      if (result && !seen.has(result.id)) seen.set(result.id, result)
    }
    // Good enough: something at street level or better was found
    if ([...seen.values()].some((r) => ORDER[r.level] <= ORDER.street)) break
  }
  return [...seen.values()].sort((a, b) => ORDER[a.level] - ORDER[b.level] || Number(b.provinceMatches) - Number(a.provinceMatches)).slice(0, 5)
}

// Link for farmers to open the buyer's pin (no API key needed)
export function mapLink(lat, lng) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
}
