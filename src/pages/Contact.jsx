import { Link } from 'react-router'
import { CONTACT, SUPPORT_CARDS, FAQS } from '../data/contact'
import './Contact.css'

// Contact page. Figma frame: Contact (node 178:833).
export default function Contact() {
  return (
    <div className="contact-page">
      {/* 1. Hero (Rectangle 226) with the 4 glass cards */}
      <section className="contact-hero container">
        <div className="contact-hero__photo">
          <div className="contact-hero__text">
            <h1>
              Let’s Connect and
              <br />
              <span>Grow</span> Together
            </h1>
            <p>
              Have questions, feedback, or need assistance?
              <br />
              We’d love to hear from you.
            </p>
            <Link to="/about" className="btn contact-hero__learn">
              Learn More <span aria-hidden="true">→</span>
            </Link>
          </div>
          <ul className="support-cards">
            {SUPPORT_CARDS.map((card) => (
              <li key={card.title}>
                <span className="support-cards__icon"><img src={card.icon} alt="" /></span>
                <h2>{card.title}</h2>
                <p>{card.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 2. Get in Touch */}
      <section className="touch container">
        <div className="touch__box">
          <h2 className="about-kicker">
            <img src="/images/home/icon-leaf.png" alt="" width="40" height="40" />
            Get in Touch
          </h2>
          <p className="touch__intro">We’re happy to answer any questions you may have.</p>
          <ul className="touch__items">
            <li>
              <span className="touch__icon"><img src="/images/contact/icon-phone.png" alt="" /></span>
              <div>
                <h3>Phone</h3>
                <a href={CONTACT.phoneLink}>{CONTACT.phoneDisplay}</a>
                <p>{CONTACT.hours}</p>
              </div>
            </li>
            <li>
              <span className="touch__icon"><img src="/images/contact/icon-email.png" alt="" /></span>
              <div>
                <h3>Email</h3>
                <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
                <p>We reply within 24 hours</p>
              </div>
            </li>
            <li>
              <span className="touch__icon"><img src="/images/contact/icon-address.png" alt="" /></span>
              <div>
                <h3>Address</h3>
                <p className="touch__address">{CONTACT.address}</p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      {/* 3. FAQ + Our Location */}
      <section className="help container">
        <div className="faq">
          <h2 className="faq__title">
            <img src="/images/contact/icon-question.png" alt="" width="26" height="26" />
            Frequently Asked Questions
          </h2>
          {FAQS.map((item) => (
            <details key={item.question} className="faq__item">
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>

        <div className="location">
          <h2 className="about-kicker">
            <img src="/images/home/icon-leaf.png" alt="" width="40" height="40" />
            Our Location
          </h2>
          <a href={CONTACT.mapLink} target="_blank" rel="noreferrer" className="location__map">
            <img src="/images/contact/map.jpg" alt={`Map showing ${CONTACT.address}`} />
            <span className="location__open">Open in Google Maps ↗</span>
          </a>
          <p className="location__credit">Map data © Google</p>
        </div>
      </section>

      {/* 4. Ready to shop banner (image 52). Subscribe box removed: decision F4, no newsletter. */}
      <section className="container">
        <div className="shop-banner">
          <div className="shop-banner__text">
            <h2>Ready to shop fresh products?</h2>
            {/* Figma: "Add to your favorites to the cart" */}
            <p>Add your favorites to the cart and support local farmers today!</p>
            <Link to="/products" className="btn shop-banner__btn">
              Shop Now <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
