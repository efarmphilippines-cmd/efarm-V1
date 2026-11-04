import { Link } from 'react-router'
import { CATEGORIES, FEATURES } from '../data/demoHome'
import FarmerAvatar from '../components/FarmerAvatar'
import { useFarmers } from '../lib/useFarmers'
import { farmerBadges } from '../lib/profiles'
import { farmArea } from '../lib/farmer'
import WhyChoose from '../components/WhyChoose'
import { useWeather, useHarvest, CurrentWeather, AdvisoryList, Forecast, HarvestTimeline, WeatherCredit } from '../components/WeatherWidgets'
import { formatDate } from '../lib/orders'
import './Home.css'

// Home page. Figma frame: Home (node 161:1669), refreshed for the UI update.
// Sections alternate on purpose: photo (hero + categories), sage, photo, sage, photo, sage.
// Removed on purpose (decisions F3, F4): customer testimonials, star ratings, newsletter form.
export default function Home() {
  const weather = useWeather()
  const harvest = useHarvest()
  const upcoming = harvest.items.slice(0, 3)
  const { state: farmersState, farmers } = useFarmers()

  return (
    <div className="home">
      {/* 1. PHOTO: full-screen hero with Shop by Categories on the right */}
      <section className="home-hero blend-bottom">
        <div className="home-wrap home-hero__inner">
          <div className="home-hero__text">
            <h1>
              <span className="home-hero__line">Sariwa mula sa Bukid,</span>{' '}
              <span className="home-hero__line">Diretso sa Inyo</span>
            </h1>
            <p>Diretsong bumili sa magsasaka. Mas sariwa para sa iyo, mas patas para sa kanila.</p>
            <Link to="/products" className="btn home-btn home-btn--primary">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="home-btn__icon">
                <circle cx="9" cy="20" r="1.4" />
                <circle cx="18" cy="20" r="1.4" />
                <path d="M2.5 3h2.6l2.4 11.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7H6.1" />
              </svg>
              Shop Now
            </Link>
          </div>

          <div className="home-categories">
            <h2>
              <img src="/images/home/icon-leaf.png" alt="" width="28" height="28" />
              Shop by Categories
            </h2>
            <ul className="category-grid">
              {CATEGORIES.map((category) => (
                <li key={category.slug}>
                  <Link to={`/products?category=${category.slug}`} className="category-card">
                    <span className="category-card__photo">
                      <img src={category.photo} alt="" />
                    </span>
                    <span className="category-card__name">{category.name}</span>
                    <span className="category-card__local">{category.local}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link to="/products" className="btn home-btn home-btn--secondary home-categories__all">
              View All Products <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. SAGE: Weather & Harvest Season Tracker (live Open-Meteo weather + farmers' harvest dates) */}
      <section className="home-band home-band--sage home-tracker ag-pattern">
        <div className="home-wrap">
          <div className="tracker-head">
            <div>
              <h2>Harvest Season Tracker</h2>
              <p>Live weather for Brgy. Binday and when each crop will be ready.</p>
            </div>
            <Link to="/harvest" className="btn page-btn page-btn--secondary page-btn--small weather__more">
              View Full Tracker <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="tracker-grid">
            <article className="tracker-panel tracker-panel--weather" aria-labelledby="home-weather-title">
              <h3 id="home-weather-title" className="tracker-panel__title">
                <span className="tracker-panel__icon"><img src="/images/home/icon-weather.png" alt="" /></span>
                Weather now
              </h3>
              <CurrentWeather weather={weather} />
              {weather.state === 'ready' && <p className="tracker-panel__sub">Next days</p>}
              <Forecast weather={weather} limit={4} />
              <WeatherCredit />
            </article>

            <article className="tracker-panel" aria-labelledby="home-harvest-title">
              <h3 id="home-harvest-title" className="tracker-panel__title">
                <span className="tracker-panel__icon"><img src="/images/home/icon-harvest.png" alt="" /></span>
                Upcoming harvests
              </h3>
              {harvest.state === 'loading' && <p className="weather-status">Loading harvest dates…</p>}
              {harvest.state === 'ready' && upcoming.length === 0 && (
                <p className="weather-status">No harvest dates listed yet. Farmers add them to their products.</p>
              )}
              {harvest.state === 'error' && <p className="weather-status">Harvest dates could not be loaded.</p>}
              {upcoming.length > 0 && <HarvestTimeline items={upcoming} formatDate={formatDate} />}
              {harvest.items.length > upcoming.length && (
                <Link to="/harvest" className="tracker-panel__more">See all {harvest.items.length} harvests →</Link>
              )}
            </article>

            <article className="tracker-panel" aria-labelledby="home-advisory-title">
              <h3 id="home-advisory-title" className="tracker-panel__title">
                <span className="tracker-panel__icon"><img src="/images/home/icon-advisory.png" alt="" /></span>
                Farm advisory
              </h3>
              <AdvisoryList weather={weather} />
              <p className="weather-credit">
                Rule-based guide from the live forecast, not an official PAGASA warning. <Link to="/harvest">How it works</Link>
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 3. PHOTO: Buy Fresh, Direct from Farmers */}
      <section className="home-fresh blend-both">
        <div className="home-wrap home-fresh__inner">
          <div className="home-fresh__text">
            <h2>
              Buy Fresh,
              <br />
              Direct from <span>Farmers</span>
            </h2>
            <p>We connect you directly with local farmers to bring you the freshest produce, fair prices, and a more sustainable future.</p>
          </div>
          <ul className="home-fresh__tiles">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="fresh-tile">
                <span className="fresh-tile__icon">
                  <img src={feature.icon} alt="" />
                </span>
                <div>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. SAGE: Meet Our Trusted Farmers */}
      <section className="home-band home-band--sage-alt home-farmers ag-pattern ag-pattern--alt">
        <div className="home-wrap">
          <div className="home-head home-head--center">
            <h2>Meet Our Trusted Farmers</h2>
            <p>The people who grow your palay, mais, monggo and mani.</p>
          </div>
          {farmersState === 'loading' && <p className="weather-status">Loading farmers…</p>}
          {farmersState === 'error' && <p className="weather-status">Farmer profiles could not be loaded right now.</p>}
          {farmersState === 'ready' && farmers.length === 0 && (
            <p className="weather-status">Our partner farmers will appear here once their accounts are approved.</p>
          )}
          {farmers.length > 0 && (
            <ul className="farmer-cards">
              {farmers.slice(0, 3).map((farmer) => (
                <li key={farmer.user_id} className="farmer-card">
                  <h3>{farmer.full_name}</h3>
                  <FarmerAvatar farmer={farmer} className="farmer-card__photo" />
                  <ul className="farmer-card__badges">
                    {farmerBadges(farmer).map((badge) => (
                      <li key={badge} className={badge === 'Verified' ? 'badge badge--verified' : 'badge'}>
                        {badge === 'Verified' && <span aria-hidden="true">✔ </span>}
                        {badge}
                      </li>
                    ))}
                  </ul>
                  {/* Farm + area, then only the first half of "About me"; the full text is on the farmer's profile page */}
                  <p className="farmer-card__place">
                    {[farmer.farm_name, farmArea(farmer) || farmer.farm_location].filter(Boolean).join(' · ') || 'Local farmer from San Fabian.'}
                  </p>
                  {farmer.bio && <p className="farmer-card__bio">{halfText(farmer.bio)}</p>}
                  <Link to={`/farmers/view?id=${farmer.user_id}`} className="farmer-card__link" aria-label={`View ${farmer.full_name}'s profile`}>
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="5" r="3.2" />
                      <path d="M2 15c.6-3.4 3-5 6-5s5.4 1.6 6 5z" />
                    </svg>
                    View Profile
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 5. PHOTO: farmers banner */}
      <div className="home-banner blend-both">
        <img src="/images/home/farmers-banner.jpg" alt="Farmers preparing rice, corn and peanuts for market" />
      </div>

      {/* 6. SAGE: Why choose eFarm? + Ready to shop (newsletter form replaced by a button, decision F4) */}
      <section className="home-band home-band--sage home-why ag-pattern">
        <div className="home-wrap">
          <WhyChoose title="Why choose eFarm?" plain />
          <div className="home-cta">
            <div>
              <h2>Ready to shop fresh products?</h2>
              <p>Add your favorites to the cart and support local farmers today!</p>
            </div>
            <Link to="/products" className="btn home-btn home-btn--primary">
              Shop Now <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}

// The first half of a farmer's "About me", cut at a whole word and ending with "…".
// Short texts (90 characters or fewer) are shown in full; the complete text is on the farmer's profile page.
export function halfText(text, shortEnough = 90) {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= shortEnough) return clean
  const cut = clean.slice(0, Math.max(shortEnough, Math.ceil(clean.length / 2)))
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:!?—-]+$/, '')}…`
}
