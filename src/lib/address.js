// Delivery address in parts (needs supabase/07_consumer_delivery.sql).
// Used by Profile Setup, My Account (consumers) and Delivery and Payment.
// The database builds the one-line profiles.address from the same parts
// (compose_address), so farmer and admin screens keep reading one line.

export const ADDRESS_FIELDS = [
  { key: 'house', column: 'address_house', label: 'House No. / Building', placeholder: 'e.g. 12 or Unit 3B', autoComplete: 'address-line2', max: 60 },
  { key: 'street', column: 'address_street', label: 'Street / Sitio / Purok', placeholder: 'e.g. Sitio Gardunio', autoComplete: 'address-line1', max: 120 },
  { key: 'barangay', column: 'address_barangay', label: 'Barangay', placeholder: 'e.g. Binday', required: true, max: 80 },
  { key: 'city', column: 'address_city', label: 'City / Municipality', placeholder: 'e.g. San Fabian', autoComplete: 'address-level2', required: true, max: 80 },
  { key: 'province', column: 'address_province', label: 'Province', placeholder: 'e.g. Pangasinan', autoComplete: 'address-level1', required: true, max: 80 },
  { key: 'zip', column: 'address_zip', label: 'ZIP Code', placeholder: 'e.g. 2433', autoComplete: 'postal-code', inputMode: 'numeric', max: 4 },
  { key: 'details', column: 'address_details', label: 'Additional Address Details', placeholder: 'Landmark, gate colour, etc. (optional)', max: 200, wide: true },
]

export const EMPTY_ADDRESS = Object.fromEntries(ADDRESS_FIELDS.map((f) => [f.key, '']))

// Saved profile → form values
export function addressFromProfile(profile) {
  return Object.fromEntries(ADDRESS_FIELDS.map((f) => [f.key, profile?.[f.column] ?? '']))
}

// Has the consumer filled in the parts at least once?
export function hasSavedAddress(profile) {
  return Boolean(profile?.address_barangay && profile?.address_city && profile?.address_province)
}

// An older one-line address saved before the parts existed (shown as a hint, never overwritten silently)
export function legacyAddress(profile) {
  return !hasSavedAddress(profile) && profile?.address ? profile.address : ''
}

// Same wording as compose_address() in the database
export function composeAddress(parts) {
  const clean = (v) => (v || '').trim()
  const provinceZip = [clean(parts.province), clean(parts.zip)].filter(Boolean).join(' ')
  const line = [clean(parts.house), clean(parts.street), clean(parts.barangay), clean(parts.city), provinceZip].filter(Boolean).join(', ')
  const details = clean(parts.details)
  return (line + (details ? ` (${details})` : '')).trim()
}

// Form values → profile columns (empty boxes become null)
export function addressToColumns(parts) {
  const columns = Object.fromEntries(ADDRESS_FIELDS.map((f) => [f.column, (parts[f.key] || '').trim() || null]))
  columns.address = composeAddress(parts) || null
  return columns
}

export function sameAddress(a, b) {
  return ADDRESS_FIELDS.every((f) => (a[f.key] || '').trim() === (b[f.key] || '').trim())
}

// Returns { fieldKey: 'message' } for the boxes that need fixing
export function checkAddress(parts) {
  const errors = {}
  for (const field of ADDRESS_FIELDS) {
    const value = (parts[field.key] || '').trim()
    if (field.required && !value) errors[field.key] = `Please enter your ${field.label.toLowerCase()}.`
    else if (value.length > field.max) errors[field.key] = `Keep this under ${field.max} characters.`
  }
  const zip = (parts.zip || '').trim()
  if (zip && !/^\d{4}$/.test(zip)) errors.zip = 'Philippine ZIP codes have 4 digits, e.g. 2433.'
  return errors
}

// Text used to look the address up on the map (most exact first, then the barangay area)
export function addressSearches(parts) {
  const clean = (v) => (v || '').trim()
  const area = [clean(parts.barangay), clean(parts.city), clean(parts.province)].filter(Boolean)
  const full = [clean(parts.house) && clean(parts.street) ? `${clean(parts.house)} ${clean(parts.street)}` : clean(parts.street), ...area].filter(Boolean)
  const searches = []
  if (full.length > area.length) searches.push({ text: full.join(', '), precision: 'street' })
  if (area.length >= 2) searches.push({ text: area.join(', '), precision: 'area' })
  return searches
}
