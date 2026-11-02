import { useState } from 'react'
import { Link } from 'react-router'
import { useWeather, useHarvest, CurrentWeather, AdvisoryList, Forecast, HarvestTimeline, WeatherCredit } from '../components/WeatherWidgets'
import { RULES, LOCATION } from '../lib/weather'
import { SOON_DAYS } from '../lib/harvest'
import { formatDate } from '../lib/orders'
import { CROPS } from '../data/products'
import './Harvest.css'

// Weather & Harvest Season Tracker, full view (SO5, SO6). A full screen not in Figma (decision D9),
// opened from "View Full Tracker" on the Home page. Same data as before:
// live forecast from Open-Meteo and the expected harvest dates farmers enter for their products.
export default function Harvest() {
  const weather = useWeather()
  const harvest = useHarvest()
  const [crop, setCrop] = useState('all')

  const items = harvest.items.filter((item) => crop === 'all' || item.crop === crop)
  const counts = {
    now: harvest.items.filter((i) => i.status.key === 'now').length,
    soon: harvest.items.filter((i) => i.status.key === 'soon').length,
    later: harvest.items.filter((i) => i.status.key === 'later').length,
  }

  return (
    <div className="harvest-page">
      {/* 1. SAGE: weather */}
      <section className="page-band page-band--sage ag-pattern harvest-weather">
        <div className="page-wrap">
          <Link to="/" className="harvest__back">← Back to Home</Link>
          <div className="page-head">
            <h1 className="harvest__title">Harvest Season Tracker</h1>
            <p>Live weather for the farms, advisories, and when each crop will be ready.</p>
          </div>

          <div className="harvest__grid">
            <section className="tracker-panel tracker-panel--weather harvest__now" aria-labelledby="weather-title">
              <h2 id="weather-title" className="tracker-panel__title">
                <span className="tracker-panel__icon"><img src="/images/home/icon-weather.png" alt="" /></span>
                Weather now
              </h2>
              <CurrentWeather weather={weather} />
              <WeatherCredit />
            </section>

            <section className="tracker-panel harvest__place" aria-labelledby="place-title">
              <h2 id="place-title" className="tracker-panel__title">
                <span className="tracker-panel__icon"><img src="/images/home/icon-harvest.png" alt="" /></span>
                Where this weather is for
              </h2>
              <img src="/images/home/weather-map.jpg" alt="Map of Pangasinan" className="harvest__map" />
              <p className="harvest__place-name">{LOCATION.name}</p>
              <p className="weather-credit">{LOCATION.latitude}° N, {LOCATION.longitude}° E · updated every 15 minutes</p>
            </section>

            <section className="tracker-panel harvest__week" aria-labelledby="week-title">
              <h2 id="week-title" className="tracker-panel__title">Next 7 days</h2>
              <p className="tracker-panel__sub">High / low temperature, rain amount and chance of rain</p>
              {weather.state === 'loading' && <p className="weather-status">Loading the forecast…</p>}
              {weather.state === 'error' && <p className="weather-status">The forecast is unavailable right now.</p>}
              <Forecast weather={weather} />
            </section>

            <section className="tracker-panel harvest__advisory" aria-labelledby="advisory-title">
              <h2 id="advisory-title" className="tracker-panel__title">
                <span className="tracker-panel__icon"><img src="/images/home/icon-advisory.png" alt="" /></span>
                Farm advisory
              </h2>
              <AdvisoryList weather={weather} />
              <details className="harvest__rules">
                <summary>How are advisories decided?</summary>
                <p>eFarm checks the forecast for today and the next {RULES.daysAhead - 1} days:</p>
                <ul>
                  <li><strong>Red:</strong> {RULES.heavyRainMm} mm of rain or more in a day, or wind of {RULES.strongWindKmh} km/h or more.</li>
                  <li><strong>Yellow:</strong> {RULES.rainMm} mm of rain or more, a {RULES.rainChance}% or higher chance of rain, or {RULES.hotC} °C or hotter.</li>
                  <li><strong>Green:</strong> none of the above.</li>
                </ul>
                <p>This is a guide made by eFarm from the forecast. It is not an official PAGASA warning.</p>
              </details>
            </section>
          </div>
        </div>
      </section>

      {/* 2. SAGE (mirrored): harvests */}
      <section className="page-band page-band--sage-alt ag-pattern ag-pattern--alt harvest__list" aria-labelledby="harvest-title">
        <div className="page-wrap">
          <div className="page-head">
            <h2 id="harvest-title">Upcoming Harvests</h2>
            <p>From the expected harvest dates farmers enter for their products.</p>
          </div>

          {harvest.state === 'ready' && harvest.items.length > 0 && (
            <ul className="harvest-summary">
              <li className="harvest-summary__item harvest-summary__item--now"><strong>{counts.now}</strong> Harvesting now</li>
              <li className="harvest-summary__item harvest-summary__item--soon"><strong>{counts.soon}</strong> Within {SOON_DAYS} days</li>
              <li className="harvest-summary__item harvest-summary__item--later"><strong>{counts.later}</strong> Later</li>
            </ul>
          )}

          <div className="order-tabs harvest__tabs" role="tablist" aria-label="Filter by crop">
            <button type="button" role="tab" aria-selected={crop === 'all'} className={crop === 'all' ? 'order-tab is-on' : 'order-tab'} onClick={() => setCrop('all')}>All crops</button>
            {CROPS.map((c) => (
              <button key={c.slug} type="button" role="tab" aria-selected={crop === c.slug}
                className={crop === c.slug ? 'order-tab is-on' : 'order-tab'} onClick={() => setCrop(c.slug)}>{c.name}</button>
            ))}
          </div>

          {harvest.state === 'loading' && <p className="weather-status">Loading harvest dates…</p>}
          {harvest.state === 'error' && <p className="weather-status">Harvest dates could not be loaded. Please refresh the page.</p>}
          {harvest.state === 'ready' && items.length === 0 && (
            <p className="weather-status harvest__empty">No upcoming harvests listed{crop !== 'all' ? ' for this crop' : ''} yet. Farmers add expected harvest dates to their products.</p>
          )}
          {items.length > 0 && (
            <ul className="harvest-items">
              {items.map((item) => (
                <li key={item.id} className={`harvest-item harvest-item--${item.status.key}`}>
                  <span className={`status-pill status-pill--${item.status.key} harvest-badge`}>{item.status.label}</span>
                  <div className="harvest-item__info">
                    <Link to={`/product?id=${item.id}`} className="harvest-item__name">{item.name}</Link>
                    <p>{item.cropName} · {item.farmName}</p>
                  </div>
                  <div className="harvest-item__when">
                    <p className="harvest-item__dates">{formatDate(item.status.from)} – {formatDate(item.status.to)}</p>
                    {item.harvestSeason && <p className="harvest-item__season">{item.harvestSeason}</p>}
                  </div>
                  <p className="harvest-item__stock">{item.stock > 0 ? `${item.stock} ${item.unit} available` : 'Sold out'}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="harvest__help">
            “Harvesting now” = today is within the farmer’s expected harvest dates. “In X days” = days until the harvest starts (within {SOON_DAYS} days counts as soon).
          </p>
        </div>
      </section>
    </div>
  )
}

