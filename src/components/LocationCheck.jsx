import { useEffect, useRef, useState } from 'react'
import MapPreview from './MapPreview'
import { composeAddress } from '../lib/address'
import { searchAddress, mapboxProblem } from '../lib/mapbox'

// "Check the location on the map" under the Delivery Address boxes (Mapbox).
// 1. The buyer presses Find on map (we never search while they type).
// 2. Mapbox suggests up to 5 places IN THE TOWN THEY TYPED; each says how exact it is.
// 3. The pin goes to the chosen suggestion. It is only a suggestion: they can drag it or tap the map.
// 4. "Yes, this is my delivery location" confirms it. Only a confirmed pin is saved with the order.
// Changing the address, choosing another suggestion or moving the pin un-confirms it.
// Nothing found? We say so (no random pin). They can still mark the spot by hand, or skip the map.
//   parts : the address boxes      pin : the CONFIRMED { lat, lng } or null      onPin : (pin | null) => void
//   savedPin (optional): a pin saved earlier for exactly this address (profile). It is shown on the map
//   as a starting point, but it still has to be confirmed again here.
const LEVEL_TEXT = {
  exact: 'Mapbox found this house or building. Check that the pin is on the right spot.',
  street: 'Mapbox found the street, not the exact house. Drag the pin or tap the map to mark your house.',
  area: 'Mapbox could only find the barangay area. Drag the pin or tap the map to mark your house.',
  city: 'Mapbox could only find the town, not your barangay or street. Please move the pin to your house.',
  province: 'Mapbox could only find the province. Please move the pin to your house.',
}

export default function LocationCheck({ parts, pin, onPin, savedPin = null, confirmedText = 'Delivery location confirmed. It will be saved with this order.' }) {
  const startText = composeAddress(parts)
  const fromSaved = Boolean(savedPin && Number.isFinite(Number(savedPin.lat)))
  const [status, setStatus] = useState(fromSaved ? 'saved' : 'idle') // idle | saved | searching | found | notfound | error | manual
  const [results, setResults] = useState([])
  const [chosenId, setChosenId] = useState('')
  const [point, setPoint] = useState(fromSaved ? { lat: Number(savedPin.lat), lng: Number(savedPin.lng) } : null) // where the pin is now
  const [view, setView] = useState(fromSaved ? { lat: Number(savedPin.lat), lng: Number(savedPin.lng), zoom: 17, key: 'saved' } : null)
  const [moved, setMoved] = useState(false)
  const [errorText, setErrorText] = useState('')
  const [searchedText, setSearchedText] = useState(fromSaved ? startText : '')
  const abortRef = useRef(null)

  const text = composeAddress(parts)
  const canSearch = Boolean(parts.barangay?.trim() && parts.city?.trim() && parts.province?.trim())
  const stale = Boolean(searchedText) && text !== searchedText
  const chosen = results.find((r) => r.id === chosenId)

  // The address was edited after the search: the old pin no longer matches
  useEffect(() => {
    if (stale && pin) onPin(null)
  }, [stale, pin, onPin])

  useEffect(() => () => abortRef.current?.abort(), [])

  function choose(result) {
    setChosenId(result.id)
    setPoint({ lat: result.lat, lng: result.lng })
    setView({ lat: result.lat, lng: result.lng, zoom: result.zoom, key: `${result.id}-${Date.now()}` })
    setMoved(false)
    onPin(null)
  }

  async function find() {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus('searching')
    setErrorText('')
    onPin(null)
    try {
      const found = await searchAddress(parts, controller.signal)
      setSearchedText(text)
      setResults(found)
      if (found.length === 0) {
        setPoint(null)
        setChosenId('')
        setStatus('notfound')
        return
      }
      setStatus('found')
      choose(found[0])
    } catch (error) {
      if (error.name === 'AbortError') return
      setSearchedText(text)
      setResults([])
      setPoint(null)
      setStatus('error')
      setErrorText(error.message)
    }
  }

  // No good result: let the buyer mark the spot themselves (starting from the whole Philippines, no pin)
  function markByHand() {
    setStatus('manual')
    setChosenId('')
    setPoint(null)
    setView(null)
    setMoved(false)
    onPin(null)
  }

  function movePin(next) {
    setPoint(next)
    setMoved(true)
    if (pin) onPin(null)
  }

  if (mapboxProblem) {
    return (
      <div className="loc-check">
        <h3>Check the location on the map</h3>
        <p className="loc-check__status loc-check__status--error">
          The map is not set up on this website yet. You can still place the order: the farmer will use the written address.
        </p>
      </div>
    )
  }

  const message = stale
    ? 'The address changed. Press “Find on map” again to update the pin.'
    : {
        idle: 'Press “Find on map” to see where this address is.',
        searching: 'Looking up the address with Mapbox…',
        found: chosen ? LEVEL_TEXT[chosen.level] : '',
        notfound: `Mapbox could not find this address in ${parts.city || 'your town'}, ${parts.province || 'your province'}. Check the spelling of the barangay, town and province. You can still place the order: the farmer will use the written address.`,
        error: `${errorText || 'The map search is not available right now.'} You can still place the order: the farmer will use the written address.`,
        manual: point ? 'Pin placed by you. Drag it if you need to, then confirm.' : 'Zoom in and tap the map on your house to place the pin.',
        saved: 'This is the pin saved with your address. Check it, move it if needed, then confirm. Or press “Find on map”.',
      }[status]

  const statusClass = stale ? 'stale' : status === 'found' && chosen && chosen.level !== 'exact' ? 'area' : status

  return (
    <div className="loc-check">
      <div className="loc-check__head">
        <div>
          <h3>Check the location on the map</h3>
          <p className={`loc-check__status loc-check__status--${statusClass}`} role="status" aria-live="polite">{message}</p>
        </div>
        <button type="button" className="cf-btn cf-btn--ghost" onClick={find} disabled={!canSearch || status === 'searching'}
          title={canSearch ? undefined : 'Enter the barangay, city and province first'}>
          <PinIcon /> {status === 'idle' || status === 'saved' ? 'Find on map' : 'Find again'}
        </button>
      </div>

      {!stale && results.length > 1 && status === 'found' && (
        <fieldset className="loc-results">
          <legend>Mapbox suggestions: choose the one that matches your address</legend>
          {results.map((result) => (
            <label key={result.id} className={result.id === chosenId ? 'loc-result is-chosen' : 'loc-result'}>
              <input type="radio" name="loc-result" checked={result.id === chosenId} onChange={() => choose(result)} />
              <span className="loc-result__text">
                <strong>{result.label}</strong>
                <span className={`loc-badge loc-badge--${result.level}`}>{result.precisionLabel}</span>
                {!result.provinceMatches && <span className="loc-badge loc-badge--warn">Province not shown, please check</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {(status === 'notfound' || status === 'error') && !stale && (
        <button type="button" className="cf-link loc-check__manual" onClick={markByHand}>Mark the location on the map myself</button>
      )}

      {!stale && (status === 'found' || status === 'manual' || status === 'saved') && (
        <>
          {status === 'found' && chosen && results.length === 1 && (
            <p className="loc-check__match">
              <span className={`loc-badge loc-badge--${chosen.level}`}>{chosen.precisionLabel}</span> {chosen.label}
            </p>
          )}
          <MapPreview key={status} point={point} view={view} onMove={movePin} />
          {point && (
            <div className={pin ? 'loc-check__confirm is-confirmed' : 'loc-check__confirm'}>
              {pin ? (
                <>
                  <p><span className="loc-check__tick" aria-hidden="true">✓</span> {confirmedText}</p>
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
          )}
          {point && (
            <p className="cf-hint loc-check__coords">
              Selected point: {point.lat.toFixed(6)}, {point.lng.toFixed(6)}{moved ? ' (moved by you)' : chosen ? ` · ${chosen.label}` : ''}.
              The written address above is always sent to the farmer too.
            </p>
          )}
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
