import { useState } from 'react'
import { Link } from 'react-router'
import { useWeather, useHarvest, CurrentWeather, AdvisoryList, Forecast, WeatherCredit } from '../components/WeatherWidgets'
import { RULES } from '../lib/weather'
import { SOON_DAYS } from '../lib/harvest'
import { formatDate } from '../lib/orders'
import { CROPS } from '../data/products'
import './Home.css'
import './Harvest.css'

// Harvest Season Tracker + Weather Advisory (SO5, SO6). A full screen not in Figma (decision D9),
// opened from "View Full Tracker" on the Home page.
export default function Harvest() {
  const weather = useWeather()
  const harvest = useHarvest()
  const [crop, setCrop] = useState('all')

  const items = harvest.items.filter((item) => crop === 'all' || item.crop === crop)

  return (
    <div className="harvest container">
      <h1 className="harvest__title">Harvest Season Tracker</h1>
      <p className="harvest__lead">Live weather for the farms, advisories, and when each crop will be ready.</p>

      <div className="harvest__grid">
        <section className="tracker-card harvest__weather" aria-labelledby="weather-title">
          <header className="tracker-card__head">
            <span className="tracker-card__icon"><img src="/images/home/icon-harvest.png" alt="" /></span>
            <h2 id="weather-title">Weather Tracker</h2>
          </header>
          <div className="tracker-card__body">
            <CurrentWeather weather={weather} />
            <h3 className="harvest__sub">Next 7 days (rain amount · chance)</h3>
            <Forecast weather={weather} />
            <WeatherCredit />
          </div>
        </section>

        <section className="tracker-card" aria-labelledby="advisory-title">
          <header className="tracker-card__head">
            <span className="tracker-card__icon"><img src="/images/home/icon-advisory.png" alt="" /></span>
            <h2 id="advisory-title">Advisory Alert</h2>
          </header>
          <div className="tracker-card__body">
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
          </div>
        </section>
      </div>

      <section className="harvest__list" aria-labelledby="harvest-title">
        <h2 id="harvest-title" className="section-title section-title--small">
          <img src="/images/home/icon-leaf.png" alt="" width="44" height="44" />
          Upcoming Harvests
        </h2>
        <div className="order-tabs" role="tablist" aria-label="Filter by crop">
          <button type="button" role="tab" aria-selected={crop === 'all'} className={crop === 'all' ? 'order-tab is-on' : 'order-tab'} onClick={() => setCrop('all')}>All crops</button>
          {CROPS.map((c) => (
            <button key={c.slug} type="button" role="tab" aria-selected={crop === c.slug}
              className={crop === c.slug ? 'order-tab is-on' : 'order-tab'} onClick={() => setCrop(c.slug)}>{c.name}</button>
          ))}
        </div>

        {harvest.state === 'loading' && <p className="weather-status">Loading harvest dates…</p>}
        {harvest.state === 'error' && <p className="weather-status">Harvest dates could not be loaded. Please refresh the page.</p>}
        {harvest.state === 'ready' && items.length === 0 && (
          <p className="weather-status">No upcoming harvests listed{crop !== 'all' ? ' for this crop' : ''} yet. Farmers add expected harvest dates to their products.</p>
        )}
        {items.length > 0 && (
          <ul className="harvest-items">
            {items.map((item) => (
              <li key={item.id} className={`harvest-item harvest-item--${item.status.key}`}>
                <span className={`harvest-badge harvest-badge--${item.status.key}`}>{item.status.label}</span>
                <div className="harvest-item__info">
                  <Link to={`/product?id=${item.id}`} className="harvest-item__name">{item.name}</Link>
                  <p>{item.cropName} · {item.farmName}</p>
                  <p className="harvest-item__dates">
                    {formatDate(item.status.from)} – {formatDate(item.status.to)}
                    {item.harvestSeason ? ` · ${item.harvestSeason}` : ''}
                  </p>
                </div>
                <p className="harvest-item__stock">{item.stock > 0 ? `${item.stock} ${item.unit} available` : 'Sold out'}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="dash-help">
          “Harvesting now” = today is within the farmer’s expected harvest dates. “In X days” = the harvest starts within {SOON_DAYS} days (or later).
        </p>
      </section>
    </div>
  )
}
