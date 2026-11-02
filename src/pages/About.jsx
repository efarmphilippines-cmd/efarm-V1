import { useState } from 'react'
import { Link } from 'react-router'
import { HERO_POINTS, PROMISES, MISSION_VISION_VALUES, ABOUT_IMPACT, JOURNEY } from '../data/about'
import { useFarmers } from '../lib/useFarmers'
import './About.css'

// A journey photo that shows a soft placeholder box if the picture file is missing
function JourneyPhoto({ src, alt }) {
  const [missing, setMissing] = useState(false)
  if (missing) {
    return (
      <div className="journey__photo journey__photo--missing" role="img" aria-label={alt}>
        <img src="/images/about/icon-truck.png" alt="" />
      </div>
    )
  }
  return <img src={src} alt={alt} className="journey__photo" onError={() => setMissing(true)} />
}

// About Us page. Figma frame: About us (node 178:639), refreshed for the UI update.
// Full-width sections alternate: photo, sage, photo, sage. All text is the original About content.
export default function About() {
  // "Partner Farmers" is counted from approved farmer accounts in the database
  const { state, farmers } = useFarmers()
  const impact = ABOUT_IMPACT.map((item) =>
    item.label === 'Partner Farmers' ? { ...item, value: state === 'ready' ? String(farmers.length) : '…' } : item,
  )

  return (
    <div className="about-page">
      {/* 1. PHOTO: full-width hero (the photo has a soft light area on the left for the text) */}
      <section className="page-hero page-hero--light about-hero blend-bottom">
        <div className="page-wrap page-hero__text">
          <h1>
            Growing a Better
            <br />
            Future, <span>Together.</span>
          </h1>
          <p>
            eFarm was founded with a simple mission: to connect farmers and consumers for a fairer, fresher, and more sustainable food system.
          </p>
          <div className="page-hero__buttons">
            <Link to="/products" className="btn page-btn page-btn--primary">
              Shop Fresh Products <span aria-hidden="true">→</span>
            </Link>
            <Link to="/farmers" className="btn page-btn page-btn--secondary">
              Meet the Farmers
            </Link>
          </div>
        </div>
      </section>

      {/* 2. SAGE: who we are (points + Our Promise) and Mission, Vision & Values */}
      <section className="page-band page-band--sage purpose ag-pattern">
        <div className="page-wrap">
          <div className="about-intro">
            <div>
              <div className="page-head">
                <h2>Who We Are</h2>
                <p>A local online market for the farmers of Sitio Gardunio, Barangay Binday, San Fabian, Pangasinan.</p>
              </div>
              <ul className="about-points">
                {HERO_POINTS.map((point) => (
                  <li key={point.title}>
                    <span className="about-icon"><img src={point.icon} alt="" /></span>
                    <div>
                      <h3>{point.title}</h3>
                      <p>{point.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="promise">
              <h3>
                <img src="/images/about/icon-shield.png" alt="" width="24" height="22" />
                Our Promise
              </h3>
              <ul>
                {PROMISES.map((item) => (
                  <li key={item}>
                    <span className="promise__check" aria-hidden="true">✓</span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="page-head page-head--center about-mvv-head">
            <h2>Our Mission, Vision &amp; Values</h2>
          </div>
          <ul className="purpose__cards">
            {MISSION_VISION_VALUES.map((card) => (
              <li key={card.title}>
                <span className="about-icon about-icon--big"><img src={card.icon} alt="" /></span>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 3. PHOTO: Making an Impact */}
      <section className="about-impact blend-both">
        <div className="page-wrap">
          <div className="about-impact__head">
            <h2>Making an Impact</h2>
            {/* Figma: "Together with out farmers" */}
            <p>Together with our farmers and customers, we are building a stronger and more sustainable food system.</p>
          </div>
          <ul className="about-impact__box">
            {impact.map((item) => (
              <li key={item.label}>
                <span className="about-icon"><img src={item.icon} alt="" /></span>
                <p className="about-impact__value">{item.value}</p>
                <p className="about-impact__label">{item.label}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. SAGE: Farm-to-Table Journey */}
      <section className="page-band page-band--sage-alt journey ag-pattern ag-pattern--alt">
        <div className="page-wrap">
          <div className="page-head page-head--center">
            <h2>Farm-to-Table Journey</h2>
            <p>From our farm to your table: fresh, simple, and honest.</p>
          </div>
          <ol className="journey__steps">
            {JOURNEY.map((step, index) => (
              <li key={step.title}>
                <div className="journey__media">
                  <JourneyPhoto src={step.photo} alt={step.alt} />
                  <span className="journey__number" aria-hidden="true">{index + 1}</span>
                </div>
                <div className="journey__text">
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}
