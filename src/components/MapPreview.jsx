import { useEffect, useRef, useState } from 'react'

// Interactive map (Leaflet + OpenStreetMap tiles, free, no API key).
// Leaflet is only downloaded when a map is actually shown.
//   point     : { lat, lng } where the pin is
//   centerKey : changes when a NEW search result arrives → the map jumps there
//   onMove    : called with { lat, lng } when the buyer drags the pin or taps the map
export default function MapPreview({ point, centerKey, onMove, zoom = 17 }) {
  const boxRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const onMoveRef = useRef(onMove)
  const [state, setState] = useState('loading')

  useEffect(() => {
    onMoveRef.current = onMove
  })

  // Create the map once
  useEffect(() => {
    let cancelled = false
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
      .then(([module]) => {
        if (cancelled || !boxRef.current) return
        const L = module.default || module
        const map = L.map(boxRef.current, { scrollWheelZoom: false, tap: true }).setView([point.lat, point.lng], zoom)
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
        }).addTo(map)
        // A CSS pin (no image files needed)
        const icon = L.divIcon({ className: 'map-pin', html: '<span class="map-pin__head"></span>', iconSize: [30, 42], iconAnchor: [15, 40] })
        const marker = L.marker([point.lat, point.lng], { draggable: true, icon, keyboard: true, title: 'Delivery location. Drag to adjust.' }).addTo(map)
        marker.on('dragend', () => {
          const where = marker.getLatLng()
          onMoveRef.current?.({ lat: where.lat, lng: where.lng })
        })
        map.on('click', (event) => {
          marker.setLatLng(event.latlng)
          onMoveRef.current?.({ lat: event.latlng.lat, lng: event.latlng.lng })
        })
        mapRef.current = map
        markerRef.current = marker
        setState('ready')
      })
      .catch(() => {
        if (!cancelled) setState('error')
      })
    return () => {
      cancelled = true
      mapRef.current?.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A new search result: move the pin and the view there
  useEffect(() => {
    if (state !== 'ready' || !point) return
    markerRef.current.setLatLng([point.lat, point.lng])
    mapRef.current.setView([point.lat, point.lng], zoom)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerKey, state])

  return (
    <div className="map-preview">
      <div ref={boxRef} className="map-preview__map" role="application" aria-label="Map of the delivery location. Drag the pin to adjust it." />
      {state === 'loading' && <p className="map-preview__overlay">Loading map…</p>}
      {state === 'error' && <p className="map-preview__overlay">The map could not be loaded. You can still place the order with the written address.</p>}
    </div>
  )
}
