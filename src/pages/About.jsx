import { useState } from 'react'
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

// About Us page. Figma frame: About us (node 178:639).
export default function About() {
  // "Partner Farmers" is counted from approved farmer accounts in the database
  const { state, farmers } = useFarmers()
  const impact = ABOUT_IMPACT.map((item) =>
    item.label === 'Partner Farmers' ? { ...item, value: state === 'ready' ? String(farmers.length) : '…' } : item,
  )

  return (
    <div className="about-page">
      {/* 1. Hero (Frame 1000011712, image 56) */}
      <section className="about-hero container">
        <div className="about-hero__photo">
          <div className="about-hero__text">
            <h1>
              Growing a Better
              <br />
              Future, <span>Together.</span>
            </h1>
            <p className="about-hero__lead">
              eFarm was founded with a simple mission: to connect farmers and consumers for a fairer, fresher, and more sustainable food system.
            </p>
            <ul className="about-hero__points">
              {HERO_POINTS.map((point) => (
                <li key={point.title}>
                  <span className="about-hero__icon"><img src={point.icon} alt="" /></span>
                  <div>
                    <h2>{point.title}</h2>
                    <p>{point.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="promise">
            <h2>
              <img src="/images/about/icon-shield.png" alt="" width="24" height="22" />
              Our Promise
            </h2>
            <ul>
              {PROMISES.map((item) => (
                <li key={item}>
                  <img src="/images/about/icon-check.png" alt="" width="20" height="12" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 2. Our Purpose: Mission, Vision & Values */}
      <section className="purpose container">
        <p className="about-kicker">
          <img src="/images/home/icon-leaf.png" alt="" width="40" height="40" />
          Our Purpose
        </p>
        <h2 className="about-heading">
          Our Mission, Vision &amp; <span className="text-green">Values</span>
        </h2>
        <ul className="purpose__cards">
          {MISSION_VISION_VALUES.map((card) => (
            <li key={card.title}>
              <span className="about-oval"><img src={card.icon} alt="" /></span>
              <h3>{card.title}</h3>
              <p>{card.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 3. Making an Impact */}
      <section className="about-impact container">
        <h2 className="about-kicker">
          <img src="/images/home/icon-leaf.png" alt="" width="40" height="40" />
          Making an Impact
        </h2>
        {/* Figma: "Together with out farmers" */}
        <p className="about-impact__intro">
          Together with our farmers and customers, we are building a stronger and more sustainable food system.
        </p>
        <ul className="about-impact__box">
          {impact.map((item) => (
            <li key={item.label}>
              <span className="about-oval about-oval--big"><img src={item.icon} alt="" /></span>
              <p className="about-impact__value">{item.value}</p>
              <p className="about-impact__label">{item.label}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 4. Farm-to-Table Journey (Section 228:724) */}
      <section className="journey">
        <div className="container">
          <h2 className="about-kicker">
            <img src="/images/home/icon-leaf.png" alt="" width="40" height="40" />
            Farm-to-Table Journey
          </h2>
          <p className="journey__intro">From our farm to your table: fresh, simple, and honest.</p>
          <ol className="journey__steps">
            {JOURNEY.map((step) => (
              <li key={step.title}>
                <div className="journey__media">
                  <JourneyPhoto src={step.photo} alt={step.alt} />
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}
