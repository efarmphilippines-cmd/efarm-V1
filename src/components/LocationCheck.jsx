import { useEffect, useState } from 'react'
import MapPreview from './MapPreview'
import { composeAddress } from '../lib/address'
import { findAddress } from '../lib/geocode'

// "Check the location on the map" under the Delivery Address boxes.
// 1. The buyer presses Find on map (we never search while they type).
// 2. The pin shows the search result. It is only a SUGGESTION: they can drag it or tap the map.
// 3. They press "Yes, this is my delivery location". Only then is the pin saved with the order.
// Changing the address or moving the pin again un-confirms it.
//   parts    : the address boxes
//   pin      : the CONFIRMED { lat, lng } (or null)
//   onPin    : called with the confirmed { lat, lng } or null
export default function LocationCheck({ parts, pin, onPin }) {
  const [status, setStatus] = useState('idle') // idle | searching | street | area | notfound | error
  const [point, setPoint] = useState(null) // where the pin is now
  const [searchedText, setSearchedText] = useState('')
  const [centerKey, setCenterKey] = useState(0)
  const [moved, setMoved] = useState(false)

  const text = composeAddress(parts)
  const canSearch = Boolean(parts.barangay?.trim() && parts.city?.trim() && parts.province?.trim())
  const stale = Boolean(searchedText) && text !== searchedText

  // The address was edited after the search: the old pin no longer matches
  useEffect(() => {
    if (stale && pin) onPin(null)
  }, [stale, pin, onPin])

  async function find() {
    setStatus('searching')
    setMoved(false)
    onPin(null)
    try {
      const found = await findAddress(parts)
      setSearchedText(text)
      if (!found) {
        setPoint(null)
        setStatus('notfound')
        return
      }
      setPoint({ lat: found.lat, lng: found.lng })
      setCenterKey((k) => k + 1)
      setStatus(found.precision === 'street' ? 'street' : 'area')
    } catch {
      setSearchedText(text)
      setPoint(null)
      setStatus('error')
    }
  }

  function movePin(next) {
    setPoint(next)
    setMoved(true)
    if (pin) onPin(null)
  }

  const message = {
    idle: 'Press “Find on map” to see where this address is.',
    searching: 'Looking up the address…',
    street: 'We found this address. Check that the pin is on your house. Drag the pin or tap the map to correct it.',
    area: 'We could only find the barangay area, not the exact street. Drag the pin or tap the map to mark your house.',
    notfound: 'We could not find this address on the map. Check the spelling of the barangay, town and province. You can still place the order: the farmer will use the written address.',
    error: 'The map search is not available right now. You can still place the order: the farmer will use the written address.',
  }[status]

  return (
    <div className="loc-check">
      <div className="loc-check__head">
        <div>
          <h3>Check the location on the map</h3>
          <p className={`loc-check__status loc-check__status--${stale ? 'stale' : status}`} role="status" aria-live="polite">
            {stale ? 'The address changed. Press “Find on map” again to update the pin.' : message}
          </p>
        </div>
        <button type="button" className="cf-btn cf-btn--ghost" onClick={find} disabled={!canSearch || status === 'searching'}
          title={canSearch ? undefined : 'Enter the barangay, city and province first'}>
          <PinIcon /> {status === 'idle' ? 'Find on map' : 'Find again'}
        </button>
      </div>

      {point && !stale && (
        <>
          <MapPreview point={point} centerKey={centerKey} onMove={movePin} />
          <div className={pin ? 'loc-check__confirm is-confirmed' : 'loc-check__confirm'}>
            {pin ? (
              <>
                <p><span className="loc-check__tick" aria-hidden="true">✓</span> Delivery location confirmed. It will be saved with this order.</p>
                <button type="button" className="cf-link" onClick={() => onPin(null)}>Change</button>
              </>
            ) : (
              <>
                <p>{moved ? 'Pin moved. Is it on your house now?' : 'Is the pin on the right place?'}</p>
                <button type="button" className="cf-btn cf-btn--primary" onClick={() => onPin(point)}>
                  Yes, this is my delivery location
                </button>
              </>
            )}
          </div>
          <p className="cf-hint">Map data © OpenStreetMap contributors. The written address above is always sent to the farmer too.</p>
        </>
      )}
    </div>
  )
}

function PinIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}
