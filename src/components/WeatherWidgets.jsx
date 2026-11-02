import { useEffect, useState } from 'react'
import './WeatherWidgets.css'
import { fetchWeather, buildAdvisories, describe, formatTime, LOCATION } from '../lib/weather'
import { fetchHarvestItems } from '../lib/harvest'

// Loads the real forecast once per page. state: 'loading' | 'ready' | 'error'
export function useWeather() {
  const [result, setResult] = useState({ state: 'loading', data: null, advisories: [] })
  useEffect(() => {
    let cancelled = false
    fetchWeather()
      .then((data) => !cancelled && setResult({ state: 'ready', data, advisories: buildAdvisories(data.daily) }))
      .catch(() => !cancelled && setResult({ state: 'error', data: null, advisories: [] }))
    return () => {
      cancelled = true
    }
  }, [])
  return result
}

// Loads the harvest items once per page. state: 'loading' | 'ready' | 'error'
export function useHarvest() {
  const [result, setResult] = useState({ state: 'loading', items: [] })
  useEffect(() => {
    let cancelled = false
    fetchHarvestItems()
      .then((items) => !cancelled && setResult({ state: 'ready', items }))
      .catch(() => !cancelled && setResult({ state: 'error', items: [] }))
    return () => {
      cancelled = true
    }
  }, [])
  return result
}

// Required credit for Open-Meteo data (CC BY 4.0)
export function WeatherCredit() {
  return (
    <p className="weather-credit">
      <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo.com</a> · {LOCATION.name}
    </p>
  )
}

// Current conditions: big temperature + condition, then small stat tiles (only data Open-Meteo really gives)
export function CurrentWeather({ weather }) {
  if (weather.state === 'loading') return <p className="weather-status">Loading live weather…</p>
  if (weather.state === 'error') {
    return <p className="weather-status">Live weather is unavailable right now. Please check your internet connection and refresh.</p>
  }
  const now = weather.data.current
  const today = weather.data.daily[0]
  const { label, icon } = describe(now.code)
  return (
    <div className="weather-now">
      <div className="weather-now__main">
        <span className="weather-now__icon" aria-hidden="true">{icon}</span>
        <div>
          <p className="weather-now__temp">{Math.round(now.temperature)}°C</p>
          <p className="weather-now__label">{label}</p>
          {today && <p className="weather-now__range">Today {Math.round(today.max)}° / {Math.round(today.min)}°</p>}
        </div>
      </div>
      <ul className="weather-stats">
        <li><span>Humidity</span> <strong>{now.humidity}%</strong></li>
        <li><span>Wind</span> <strong>{Math.round(now.wind)} km/h</strong></li>
        <li><span>Rain now</span> <strong>{now.precipitation} mm</strong></li>
        {today && <li><span>Rain chance</span> <strong>{today.rainChance}%</strong></li>}
      </ul>
      <p className="weather-now__updated">Updated {formatTime(now.time)}</p>
    </div>
  )
}

export function AdvisoryList({ weather }) {
  if (weather.state === 'loading') return <p className="weather-status">Checking the forecast…</p>
  if (weather.state === 'error') {
    return (
      <p className="weather-status">
        No advisory can be shown because the live forecast is unavailable. For official warnings, check PAGASA.
      </p>
    )
  }
  return (
    <ul className="alerts">
      {weather.advisories.map((advisory) => (
        <li key={advisory.level} className={`alert alert--${advisory.level}`}>
          <img src={advisory.icon} alt="" className="alert__icon" />
          <div>
            <p className="alert__title">{advisory.title}</p>
            {advisory.messages.map((message) => (
              <p key={message} className="alert__message">{message}</p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  )
}

// Day-by-day forecast strip. limit = how many days to show (7 on the full tracker).
export function Forecast({ weather, limit = 7 }) {
  if (weather.state !== 'ready') return null
  return (
    <ol className="forecast" style={{ '--days': Math.min(limit, weather.data.daily.length) }}>
      {weather.data.daily.slice(0, limit).map((day, i) => {
        const { label, icon } = describe(day.code)
        const name = i === 0 ? 'Today' : new Date(`${day.date}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'short' })
        return (
          <li key={day.date}>
            <p className="forecast__day">{name}</p>
            <p className="forecast__icon" aria-hidden="true">{icon}</p>
            <p className="sr-only">{label}</p>
            <p className="forecast__temp"><strong>{Math.round(day.max)}°</strong> <span>{Math.round(day.min)}°</span></p>
            <p className="forecast__rain" title="Rain amount and chance">
              <span aria-hidden="true">💧</span> {day.rain} mm · {day.rainChance}%
            </p>
          </li>
        )
      })}
    </ol>
  )
}

const CROP_ICONS = {
  palay: '/images/products/pill-rice.png',
  mani: '/images/products/pill-peanuts.png',
  monggo: '/images/products/pill-mungbeans.png',
  mais: '/images/products/pill-corn.png',
}

// Upcoming harvests as a simple vertical timeline (status comes from lib/harvest.js)
export function HarvestTimeline({ items, formatDate, limit }) {
  const shown = limit ? items.slice(0, limit) : items
  return (
    <ol className="timeline__list">
      {shown.map((item) => (
        <li key={item.id} className={`timeline__item timeline__item--${item.status.key}`}>
          <span className="timeline__dot" aria-hidden="true">
            {CROP_ICONS[item.crop] && <img src={CROP_ICONS[item.crop]} alt="" />}
          </span>
          <div className="timeline__text">
            <p className="timeline__stage">{item.name} · {item.farmName}</p>
            <p className="timeline__dates">{formatDate(item.status.from)} – {formatDate(item.status.to)}</p>
          </div>
          <span className={`status-pill status-pill--${item.status.key}`}>{item.status.label}</span>
        </li>
      ))}
    </ol>
  )
}
