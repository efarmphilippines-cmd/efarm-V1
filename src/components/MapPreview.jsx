import { useEffect, useRef, useState } from 'react'
import { MAPBOX_TOKEN } from '../lib/mapbox'

// Interactive Mapbox map (Mapbox GL JS). It is only downloaded when a map is actually shown.
//   point     : { lat, lng } where the pin is, or null (no pin yet: tap the map to place one)
//   view      : { lat, lng, zoom } where to look; changes when a new search result is chosen
//   onMove    : called with { lat, lng } when the buyer drags the pin or taps the map
const PH_VIEW = { lat: 12.8797, lng: 121.774, zoom: 4.6 } // the whole Philippines (used only when there is no result)
const STYLES = { map: 'mapbox://styles/mapbox/streets-v12', satellite: 'mapbox://styles/mapbox/satellite-streets-v12' }

export default function MapPreview({ point, view, onMove }) {
  const boxRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const libRef = useRef(null)
  const onMoveRef = useRef(onMove)
  const [state, setState] = useState('loading')
  const [style, setStyle] = useState('map')

  useEffect(() => {
    onMoveRef.current = onMove
  })

  // Create the map once
  useEffect(() => {
    let cancelled = false
    Promise.all([import('mapbox-gl'), import('mapbox-gl/dist/mapbox-gl.css')])
      .then(([module]) => {
        if (cancelled || !boxRef.current) return
        const mapboxgl = module.default || module
        libRef.current = mapboxgl
        mapboxgl.accessToken = MAPBOX_TOKEN
        const start = view || PH_VIEW
        const map = new mapboxgl.Map({
          container: boxRef.current,
          style: STYLES.map,
          center: [start.lng, start.lat],
          zoom: start.zoom ?? 15,
          cooperativeGestures: true, // on phones: two fingers to move the map, so the page still scrolls
          attributionControl: true,
        })
        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right')
        map.on('click', (event) => {
          placePin(event.lngLat.lat, event.lngLat.lng)
          onMoveRef.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng })
        })
        map.on('error', () => !cancelled && setState((s) => (s === 'loading' ? 'error' : s)))
        map.on('load', () => !cancelled && setState('ready'))
        mapRef.current = map
        if (point) placePin(point.lat, point.lng)
      })
      .catch(() => {
        if (!cancelled) setState('error')
      })

    function placePin(lat, lng) {
      const mapboxgl = libRef.current
      if (!mapRef.current || !mapboxgl) return
      if (!markerRef.current) {
        const marker = new mapboxgl.Marker({ color: '#33873a', draggable: true })
        marker.on('dragend', () => {
          const where = marker.getLngLat()
          onMoveRef.current?.({ lat: where.lat, lng: where.lng })
        })
        markerRef.current = marker
      }
      markerRef.current.setLngLat([lng, lat]).addTo(mapRef.current)
    }
    mapRef.current = null

    return () => {
      cancelled = true
      markerRef.current?.remove()
      mapRef.current?.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A new result was chosen: move the pin and fly there
  useEffect(() => {
    const map = mapRef.current
    const mapboxgl = libRef.current
    if (!map || !mapboxgl) return
    if (point) {
      if (!markerRef.current) {
        const marker = new mapboxgl.Marker({ color: '#33873a', draggable: true })
        marker.on('dragend', () => {
          const where = marker.getLngLat()
          onMoveRef.current?.({ lat: where.lat, lng: where.lng })
        })
        markerRef.current = marker
      }
      markerRef.current.setLngLat([point.lng, point.lat]).addTo(map)
    }
    if (view) map.flyTo({ center: [view.lng, view.lat], zoom: view.zoom, essential: false, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.key, state === 'loading'])

  function switchStyle(next) {
    setStyle(next)
    mapRef.current?.setStyle(STYLES[next]) // the pin is not part of the style, so it stays
  }

  return (
    <div className="map-preview">
      <div ref={boxRef} className="map-preview__map" role="region" aria-label="Map of the delivery location. Drag the pin or tap the map to adjust it." />
      <div className="map-preview__styles" role="group" aria-label="Map view">
        <button type="button" aria-pressed={style === 'map'} onClick={() => switchStyle('map')}>Map</button>
        <button type="button" aria-pressed={style === 'satellite'} onClick={() => switchStyle('satellite')}>Satellite</button>
      </div>
      {state === 'loading' && <p className="map-preview__overlay">Loading map…</p>}
      {state === 'error' && <p className="map-preview__overlay">The map could not be loaded. You can still place the order with the written address.</p>}
    </div>
  )
}
