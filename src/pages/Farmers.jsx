import { useState } from 'react'
import { Link } from 'react-router'
import { WHY_FARMERS, IMPACT, PRACTICES } from '../data/farmers'
import FarmerAvatar from '../components/FarmerAvatar'
import { useFarmers } from '../lib/useFarmers'
import './Farmers.css'

// Farmers page (farm-to-table transparency). Figma frame: Farmer (node 174:444).
export default function Farmers() {
  const [group, setGroup] = useState(0)
  const { state, farmers: allFarmers } = useFarmers()

  // Show approved farmers 3 at a time; the round arrow shows the next 3
  const groups = []
  for (let i = 0; i < allFarmers.length; i += 3) groups.push(allFarmers.slice(i, i + 3))
  const farmers = groups[group % Math.max(groups.length, 1)] ?? []
  const impact = IMPACT.map((item) =>
    item.label === 'Partner Farmers' ? { ...item, value: state === 'ready' ? String(allFarmers.length) : '…' } : item,
  )

  function showNextGroup() {
    setGroup((group + 1) % Math.max(groups.length, 1))
  }

  return (
    <div className="farmers-page">
      {/* 1. Hero (Rectangle 202) */}
      <section className="farmers-hero container">
        <div className="farmers-hero__photo">
          <div className="farmers-hero__text">
            <h1>
              Meet the Farmers,
              <br />
              <span>Behind Your Food</span>
            </h1>
            <p>We work hand in hand with local farmers to bring you the freshest, highest quality products.</p>
            <div className="farmers-hero__buttons">
              <Link to="/register?role=farmer" className="btn btn--green">
                <img src="/images/farmers/icon-farmer-years.png" alt="" width="18" height="18" className="invert" />
                Become a Farmer
              </Link>
              <Link to="/about" className="btn farmers-hero__learn">
                Learn More <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </div>
        <div className="farmers-hero__band" aria-hidden="true" />
      </section>

      {/* 2. Featured Farmers (Frame 1000011705 / 1000011706) */}
      <section className="featured container">
        <div className="featured__head">
          <h2 className="section-title featured__title">
            <img src="/images/home/icon-leaf.png" alt="" width="58" height="58" />
            Featured Farmers
          </h2>
          {groups.length > 1 && (
            <button type="button" className="featured__next" onClick={showNextGroup} aria-label="Show more farmers">
              <img src="/images/farmers/icon-arrow-next.png" alt="" width="34" height="34" />
            </button>
          )}
        </div>
        {state === 'loading' && <p className="featured__page">Loading farmers…</p>}
        {state === 'error' && <p className="featured__page">Farmer profiles could not be loaded right now.</p>}
        {state === 'ready' && allFarmers.length === 0 && (
          <p className="featured__page">Our partner farmers will appear here once their accounts are approved.</p>
        )}
        <ul className="featured__cards" aria-live="polite">
          {farmers.map((farmer) => (
            <li key={farmer.user_id} className="featured-card">
              <h3>{farmer.full_name}</h3>
              <span className="featured-card__ring">
                <FarmerAvatar farmer={farmer} />
              </span>
              <p className="featured-card__role">{farmer.farm_name ? `Local Farmer · ${farmer.farm_name}` : 'Local Farmer'}</p>
              {farmer.years_farming != null && (
                <p className="featured-card__line">
                  <img src="/images/farmers/icon-farmer-years.png" alt="" width="18" height="18" />
                  {farmer.years_farming} {farmer.years_farming === 1 ? 'Year' : 'Years'} of Farming
                </p>
              )}
              {farmer.bio && <p className="featured-card__bio">{farmer.bio}</p>}
              {/* Figma says "Contact via Facebook"; changed per decision F6 (no Facebook data) */}
              <Link to="/contact" className="featured-card__line featured-card__contact">
                <img src="/images/farmers/icon-contact.png" alt="" width="16" height="16" />
                Contact via eFarm
              </Link>
            </li>
          ))}
        </ul>
        {groups.length > 1 && <p className="featured__page">Group {(group % groups.length) + 1} of {groups.length}</p>}
      </section>

      {/* 3. Why Buy from Our Farmers? */}
      <section className="farmers-why">
        <div className="container farmers-split">
          <div className="farmers-split__intro">
            <h2 className="section-title section-title--small">
              <img src="/images/home/icon-leaf.png" alt="" width="52" height="52" />
              <span>
                Why Buy from
                <br />
                Our <span className="text-green">Farmers?</span>
              </span>
            </h2>
            <p>We’re building a better food system, one farmer and one community at a time.</p>
          </div>
          <ul className="farmers-why__cards">
            {WHY_FARMERS.map((item) => (
              <li key={item.title}>
                <img src={item.icon} alt="" />
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Our Impact */}
      <section className="farmers-impact">
        <div className="container farmers-split">
          <div className="farmers-split__intro">
            <h2 className="section-title section-title--small">
              <img src="/images/home/icon-leaf.png" alt="" width="52" height="52" />
              Our Impact
            </h2>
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
        </div>
      </section>

      {/* 5. Our Farming Practices */}
      <section className="practices container">
        <h2 className="section-title section-title--small">
          <img src="/images/home/icon-leaf.png" alt="" width="52" height="52" />
          Our Farming Practices
        </h2>
        <ul className="practices__cards">
          {PRACTICES.map((item) => (
            <li key={item.title}>
              <img src={item.icon} alt="" />
              <div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
