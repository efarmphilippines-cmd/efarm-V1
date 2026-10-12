import { Link } from 'react-router'
import {
  CATEGORIES,
  HARVEST_TIMELINE,
  SAMPLE_ALERTS,
  FEATURES,
  SAMPLE_FARMERS,
  WHY_CHOOSE,
} from '../data/demoHome'
import './Home.css'

// Home page. Figma frame: Home (node 161:1669).
// Sections top to bottom match the Figma frame.
// Removed on purpose (decisions F3, F4): customer testimonials, star ratings, newsletter form.
export default function Home() {
  return (
    <div className="home">
      {/* 1. Hero + Shop by Categories */}
      <section className="home-hero">
        <div className="home-hero__inner">
          <div className="home-hero__text">
            <h1>
              Quality Trust:
              <br />
              Direct to the Farm
            </h1>
            <p>We all need a little space to grow. Give yourself the space you need to find your inner you.</p>
            <Link to="/products" className="btn btn--yellow home-hero__cta">
              <img src="/images/icon-cart.png" alt="" width="14" height="18" />
              Get Started
            </Link>
          </div>

          <div className="home-categories">
            <h2>
              <img src="/images/home/icon-leaf.png" alt="" width="36" height="36" />
              Shop by Categories
            </h2>
            <ul>
              {CATEGORIES.map((category) => (
                <li key={category.slug}>
                  <Link to={`/products?category=${category.slug}`} className="home-categories__item">
                    <span className="oval oval--ring">
                      <img src={category.image} alt="" />
                    </span>
                    <span className="home-categories__label">{category.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link to="/products" className="btn btn--yellow home-categories__all">
              View All Products <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Harvest Season Tracker + Advisory Alert */}
      <section className="home-tracker">
        <div className="home-tracker__grid container">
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
                {/* Live weather is connected in Phase 8. We never show made-up readings. */}
                <div className="timeline__weather">
                  <img src="/images/home/icon-weather.png" alt="" width="72" height="72" />
                  <span className="timeline__temp">--°C</span>
                  <span className="timeline__condition">Live weather coming soon</span>
                </div>
                <ol className="timeline__list">
                  {HARVEST_TIMELINE.map((event) => (
                    <li key={event.stage} className={event.highlight ? 'is-highlight' : ''}>
                      <span className="timeline__stage">{event.stage}</span>
                      <span className="timeline__dates">{event.dates}</span>
                    </li>
                  ))}
                </ol>
                <p className="sample-note">Sample schedule</p>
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
              <ul className="alerts">
                {SAMPLE_ALERTS.map((alert) => (
                  <li key={alert.level} className={`alert alert--${alert.level}`}>
                    <img src={alert.icon} alt="" className="alert__icon" />
                    <div>
                      <p className="alert__title">{alert.title}</p>
                      <p className="alert__message">{alert.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="sample-note">Sample alerts. Live advisories connect in Phase 8.</p>
            </div>
          </article>
        </div>
      </section>

      {/* 3. Buy Fresh, Direct from Farmers */}
      <section className="home-fresh">
        <div className="home-fresh__inner container">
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
                <img src={feature.icon} alt="" className="fresh-tile__icon" />
                <div>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Meet Our Trusted Farmers */}
      <section className="home-farmers container">
        <h2 className="section-title">
          <img src="/images/home/icon-leaf.png" alt="" width="58" height="58" />
          Meet Our Trusted Farmers
        </h2>
        <ul className="farmer-cards">
          {SAMPLE_FARMERS.map((farmer) => (
            <li key={farmer.name} className="farmer-card">
              <h3>{farmer.name}</h3>
              <img src={farmer.photo} alt={`Photo of ${farmer.name}`} className="farmer-card__photo" />
              <ul className="farmer-card__badges">
                {farmer.badges.map((badge) => (
                  <li key={badge} className={badge === 'Verified' ? 'badge badge--verified' : 'badge'}>
                    {badge === 'Verified' && <span aria-hidden="true">✔ </span>}
                    {badge}
                  </li>
                ))}
              </ul>
              <p className="farmer-card__bio">{farmer.bio}</p>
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
        <p className="sample-note sample-note--center">Sample farmer profiles. Real profiles load from the database in Phase 7.</p>
      </section>

      {/* 5. Photo banner */}
      <div className="home-banner">
        <img src="/images/home/farmers-banner.jpg" alt="Farmers preparing rice, corn and peanuts for market" />
      </div>

      {/* 6. Why choose eFarm? */}
      <section className="home-why container">
        <h2 className="section-title section-title--small">
          <img src="/images/home/icon-leaf.png" alt="" width="40" height="40" />
          Why choose eFarm?
        </h2>
        <ul className="why-cards">
          {WHY_CHOOSE.map((item) => (
            <li key={item.title} className="why-card">
              <span className="oval">
                <img src={item.icon} alt="" />
              </span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 7. Ready to shop (newsletter form replaced by a button, decision F4) */}
      <section className="home-cta container">
        <div className="home-cta__text">
          <h2>Ready to shop fresh products?</h2>
          <p>Add to your favorites to the cart and support local farmers today!</p>
          <Link to="/products" className="btn btn--yellow">
            Shop Now <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  )
}
