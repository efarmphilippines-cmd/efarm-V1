import { Link } from 'react-router'
import { WHY_FARMERS, IMPACT, PRACTICES } from '../data/farmers'
import FarmerAvatar from '../components/FarmerAvatar'
import { useFarmers } from '../lib/useFarmers'
import { farmerBadges } from '../lib/profiles'
import { farmArea } from '../lib/farmer'
import './Farmers.css'

// Farmers page (farm-to-table transparency). Figma frame: Farmer (node 174:444), refreshed for the UI update.
// Full-width sections alternate: photo, sage, photo, sage.
// Every farmer shown here is an approved farmer from the database (farmer_directory); nothing is made up:
// a card only shows the details the farmer entered (farm, location, years, bio, photo).
export default function Farmers() {
  const { state, farmers } = useFarmers()
  const impact = IMPACT.map((item) =>
    item.label === 'Partner Farmers' ? { ...item, value: state === 'ready' ? String(farmers.length) : '…' } : item,
  )

  return (
    <div className="farmers-page">
      {/* 1. PHOTO: full-width hero */}
      <section className="page-hero farmers-hero blend-bottom">
        <div className="page-wrap page-hero__text">
          <h1>
            Meet the Farmers
            <br />
            <span>Behind Your Food</span>
          </h1>
          <p>We work hand in hand with local farmers to bring you the freshest, highest quality products.</p>
          <div className="page-hero__buttons">
            <Link to="/register?role=farmer" className="btn page-btn page-btn--primary">
              <img src="/images/farmers/icon-farmer-years.png" alt="" width="18" height="18" className="page-btn__icon" />
              Become a Farmer
            </Link>
            <Link to="/about" className="btn page-btn page-btn--secondary">
              Learn More <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. SAGE: every approved farmer */}
      <section className="page-band page-band--sage featured ag-pattern" id="our-farmers">
        <div className="page-wrap">
          <div className="page-head">
            <h2>Our Partner Farmers</h2>
            <p>The people of Sitio Gardunio who grow eFarm’s palay, mais, monggo and mani.</p>
          </div>

          {state === 'loading' && <p className="page-empty">Loading farmers…</p>}
          {state === 'error' && <p className="page-empty">Farmer profiles could not be loaded right now.</p>}
          {state === 'ready' && farmers.length === 0 && (
            <p className="page-empty">Our partner farmers will appear here once their accounts are approved.</p>
          )}

          {farmers.length > 0 && (
            <ul className="featured__cards">
              {farmers.map((farmer) => {
                const place = [farmer.farm_name, farmArea(farmer) || farmer.farm_location].filter(Boolean).join(' · ')
                return (
                  <li key={farmer.user_id} className="featured-card">
                    <div className="featured-card__top">
                      <FarmerAvatar farmer={farmer} className="featured-card__photo" />
                      <div className="featured-card__who">
                        <h3>{farmer.full_name}</h3>
                        <p className="featured-card__place">{place || 'Local farmer, San Fabian'}</p>
                        <ul className="featured-card__badges">
                          {farmerBadges(farmer).map((badge) => (
                            <li key={badge} className={badge === 'Verified' ? 'farmer-badge farmer-badge--verified' : 'farmer-badge'}>
                              {badge === 'Verified' && <span aria-hidden="true">✓ </span>}
                              {badge}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {farmer.years_farming != null && (
                      <p className="featured-card__line">
                        <img src="/images/farmers/icon-farmer-years.png" alt="" width="18" height="18" />
                        {farmer.years_farming} {farmer.years_farming === 1 ? 'Year' : 'Years'} of Farming
                      </p>
                    )}
                    {farmer.bio && <p className="featured-card__bio">{farmer.bio}</p>}

                    <div className="featured-card__actions">
                      <Link to={`/farmers/view?id=${farmer.user_id}`} className="btn page-btn page-btn--primary page-btn--small">
                        View Profile
                      </Link>
                      <Link to={`/products?farmer=${farmer.user_id}`} className="featured-card__contact">
                        View Products
                      </Link>
                      {/* Figma says "Contact via Facebook"; changed per decision F6 (no Facebook data) */}
                      <Link to="/contact" className="featured-card__contact">
                        <img src="/images/farmers/icon-contact.png" alt="" width="16" height="16" />
                        Contact via eFarm
                      </Link>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {/* 3. PHOTO: Why buy from our farmers */}
      <section className="farmers-why blend-both">
        <div className="page-wrap farmers-why__inner">
          <div className="farmers-why__intro">
            <h2>Why Buy from Our Farmers?</h2>
            <p>We’re building a better food system, one farmer and one community at a time.</p>
          </div>
          <ul className="farmers-why__cards">
            {WHY_FARMERS.map((item) => (
              <li key={item.title}>
                <span className="farmers-why__icon"><img src={item.icon} alt="" /></span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. SAGE: Our Impact + Our Farming Practices */}
      <section className="page-band page-band--sage-alt farmers-impact ag-pattern ag-pattern--alt">
        <div className="page-wrap">
          <div className="page-head">
            <h2>Our Impact</h2>
            <p>Together, we’re growing a stronger farming community.</p>
          </div>
          <ul className="farmers-impact__cards">
            {impact.map((item) => (
              <li key={item.label}>
                <span className="farmers-impact__icon"><img src={item.icon} alt="" /></span>
                <p className="farmers-impact__value">{item.value}</p>
                <h3>{item.label}</h3>
                <p className="farmers-impact__text">{item.text}</p>
              </li>
            ))}
          </ul>

          <div className="page-head practices__head">
            <h2>Our Farming Practices</h2>
          </div>
          <ul className="practices__cards">
            {PRACTICES.map((item) => (
              <li key={item.title}>
                <span className="practices__icon"><img src={item.icon} alt="" /></span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  )
}
