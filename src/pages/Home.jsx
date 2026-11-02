import { Link } from 'react-router'
import { CATEGORIES, FEATURES } from '../data/demoHome'
import FarmerAvatar from '../components/FarmerAvatar'
import { useFarmers } from '../lib/useFarmers'
import { farmerBadges } from '../lib/profiles'
import WhyChoose from '../components/WhyChoose'
import { useWeather, useHarvest, CurrentWeather, AdvisoryList, WeatherCredit } from '../components/WeatherWidgets'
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
              Quality Trust:
              <br />
              Direct to the Farm
            </h1>
            <p>Buy palay, mais, monggo, and mani directly from farmers in Sitio Gardunio, San Fabian.</p>
            <Link to="/products" className="btn home-btn home-btn--primary">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="home-btn__icon">
                <circle cx="9" cy="20" r="1.4" />
                <circle cx="18" cy="20" r="1.4" />
                <path d="M2.5 3h2.6l2.4 11.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7H6.1" />
              </svg>
              Get Started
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

      {/* 2. SAGE: Harvest Season Tracker + Advisory Alert */}
      <section className="home-band home-band--sage home-tracker">
        <div className="home-wrap home-tracker__grid">
          <article className="tracker-card">
            <header className="tracker-card__head">
              <span className="tracker-card__icon">
                <img src="/images/home/icon-harvest.png" alt="" />
              </span>
              <h2>Harvest Season Tracker</h2>
            </header>

            <div className="tracker-card__body tracker-card__body--split">
              <div className="weather">
                <h3>Weather Tracker</h3>
                <img src="/images/home/weather-map.jpg" alt="Map of Pangasinan" className="weather__map" />
                <Link to="/harvest" className="btn btn--white weather__more">
                  View Full Tracker <span aria-hidden="true">→</span>
                </Link>
              </div>

              <div className="timeline">
                <h3>Upcoming Events (Timeline)</h3>
                {/* Live weather from Open-Meteo (never made-up readings) */}
                <CurrentWeather weather={weather} compact />
                {harvest.state === 'ready' && upcoming.length === 0 && (
                  <p className="weather-status">No harvest dates listed yet. Farmers add them to their products.</p>
                )}
                {harvest.state === 'error' && <p className="weather-status">Harvest dates could not be loaded.</p>}
                {upcoming.length > 0 && (
                  <ol className="timeline__list">
                    {upcoming.map((item) => (
                      <li key={item.id} className={item.status.key === 'now' ? 'is-highlight' : ''}>
                        <span className="timeline__stage">{item.name} · {item.farmName}</span>
                        <span className="timeline__dates">{item.status.label}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <WeatherCredit />
              </div>
            </div>
          </article>

          <article className="tracker-card">
            <header className="tracker-card__head">
              <span className="tracker-card__icon">
                <img src="/images/home/icon-advisory.png" alt="" />
              </span>
              <h2>Advisory Alert</h2>
            </header>

            <div className="tracker-card__body">
              <h3>High Priority Alerts (List)</h3>
              <AdvisoryList weather={weather} />
              <p className="weather-credit">
                Rule-based guide from the live forecast, not an official PAGASA warning. <Link to="/harvest">How it works</Link>
              </p>
            </div>
          </article>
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
      <section className="home-band home-band--sage-alt home-farmers">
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
                  <p className="farmer-card__bio">
                    {farmer.bio || [farmer.farm_name, farmer.farm_location].filter(Boolean).join(' · ') || 'Local farmer from San Fabian.'}
                  </p>
                  <Link to="/farmers" className="farmer-card__link">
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
      <section className="home-band home-band--sage home-why">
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
