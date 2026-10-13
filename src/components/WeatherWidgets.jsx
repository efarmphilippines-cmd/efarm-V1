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

export function CurrentWeather({ weather, compact = false }) {
  if (weather.state === 'loading') return <p className="weather-status">Loading live weather…</p>
  if (weather.state === 'error') {
    return <p className="weather-status">Live weather is unavailable right now. Please check your internet connection and refresh.</p>
  }
  const now = weather.data.current
  const { label, icon } = describe(now.code)
  return (
    <div className={compact ? 'weather-now weather-now--compact' : 'weather-now'}>
      <span className="weather-now__icon" aria-hidden="true">{icon}</span>
      <div>
        <p className="weather-now__temp">{Math.round(now.temperature)}°C <span>{label}</span></p>
        <p className="weather-now__meta">
          Humidity {now.humidity}% · Wind {Math.round(now.wind)} km/h · Rain {now.precipitation} mm
        </p>
        <p className="weather-now__meta">Updated {formatTime(now.time)}</p>
      </div>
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

export function Forecast({ weather }) {
  if (weather.state !== 'ready') return null
  return (
    <ol className="forecast">
      {weather.data.daily.map((day, i) => {
        const { label, icon } = describe(day.code)
        const name = i === 0 ? 'Today' : new Date(`${day.date}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'short' })
        return (
          <li key={day.date}>
            <p className="forecast__day">{name}</p>
            <p className="forecast__icon" aria-hidden="true">{icon}</p>
            <p className="sr-only">{label}</p>
            <p className="forecast__temp">{Math.round(day.max)}° / {Math.round(day.min)}°</p>
            <p className="forecast__rain">{day.rain} mm · {day.rainChance}%</p>
          </li>
        )
      })}
    </ol>
  )
}
