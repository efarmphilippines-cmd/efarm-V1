import { useState } from 'react'
import { Link } from 'react-router'
import { CONTACT, SUPPORT_CARDS, FAQS } from '../data/contact'
import { checkName, checkEmail } from '../lib/validate'
import './Contact.css'

// Contact page. Figma frame: Contact (node 178:833), refreshed for the UI update.
// Sections: photo hero → sage "Get in Touch" (details + message form) → sage FAQ + location → photo "Ready to shop".
//
// About the message form: eFarm has no inbox in the database, so the form does NOT store or send anything itself.
// It checks what was typed and then opens the visitor's own email app with the message filled in,
// addressed to the eFarm email. The page says so plainly, so nobody thinks a message was sent when it was not.
const TOPICS = ['A question about an order', 'Delivery or pickup', 'Payment', 'Becoming an eFarm farmer', 'Something else']
const EMPTY = { name: '', email: '', topic: TOPICS[0], message: '' }

function checkMessage(value) {
  const text = value.trim()
  if (!text) return 'Please write your message.'
  if (text.length < 10) return 'Please add a few more details (at least 10 characters).'
  return ''
}

export default function Contact() {
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [mailto, setMailto] = useState('') // set after a valid message: the email-app link

  function update(field) {
    return (event) => {
      setForm((current) => ({ ...current, [field]: event.target.value }))
      if (errors[field]) setErrors((current) => ({ ...current, [field]: '' })) // typing clears that field's error
    }
  }

  function checkField(field) {
    const checks = { name: checkName, email: checkEmail, message: checkMessage }
    if (!checks[field]) return
    const message = checks[field](form[field])
    setErrors((current) => ({ ...current, [field]: message }))
  }

  function handleSubmit(event) {
    event.preventDefault()
    const found = { name: checkName(form.name), email: checkEmail(form.email), message: checkMessage(form.message) }
    Object.keys(found).forEach((key) => !found[key] && delete found[key])
    setErrors(found)
    if (Object.keys(found).length > 0) {
      document.getElementById(`contact-${Object.keys(found)[0]}`)?.focus()
      return
    }
    const subject = `eFarm: ${form.topic}`
    const body = `${form.message.trim()}\n\n— ${form.name.trim()} (${form.email.trim()})`
    const link = `mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    setMailto(link)
    window.location.href = link // opens the visitor's email app
  }

  function startOver() {
    setForm(EMPTY)
    setErrors({})
    setMailto('')
  }

  return (
    <div className="contact-page">
      {/* 1. PHOTO: full-width hero */}
      <section className="page-hero contact-hero blend-bottom">
        <div className="page-wrap page-hero__text">
          <h1>
            Let’s Connect and
            <br />
            <span>Grow</span> Together
          </h1>
          <p>Have questions, feedback, or need assistance? We’d love to hear from you.</p>
          <div className="page-hero__buttons">
            <a href="#contact-form" className="btn page-btn page-btn--primary">
              Send a Message <span aria-hidden="true">↓</span>
            </a>
            <Link to="/about" className="btn page-btn page-btn--secondary">
              Learn More <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. SAGE: support promises, contact details and the message form */}
      <section className="page-band page-band--sage touch">
        <div className="page-wrap">
          <ul className="support-cards">
            {SUPPORT_CARDS.map((card) => (
              <li key={card.title}>
                <span className="support-cards__icon"><img src={card.icon} alt="" /></span>
                <div>
                  <h2>{card.title}</h2>
                  <p>{card.text}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="touch__grid">
            <div className="touch__info">
              <div className="page-head">
                <h2>Get in Touch</h2>
                <p>We’re happy to answer any questions you may have.</p>
              </div>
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

            <div className="contact-form-card" id="contact-form">
              {mailto ? (
                <div className="contact-done" role="status">
                  <span className="contact-done__icon" aria-hidden="true">✓</span>
                  <h3>Your email app should now be open</h3>
                  <p>
                    We filled in your message for you. Press <strong>Send</strong> in your email app to deliver it to {CONTACT.email}.
                  </p>
                  <p className="contact-done__help">
                    Nothing opened? <a href={mailto} className="contact-done__again">Open it again</a> or email us directly at{' '}
                    <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>.
                  </p>
                  <button type="button" className="btn page-btn page-btn--secondary page-btn--small" onClick={startOver}>
                    Write another message
                  </button>
                </div>
              ) : (
                <form className="contact-form" onSubmit={handleSubmit} noValidate>
                  <h3>Send us a message</h3>
                  <p className="contact-form__note">This opens your own email app with your message ready to send.</p>

                  <div className="contact-form__row">
                    <Field id="contact-name" label="Full name" error={errors.name}>
                      <input
                        id="contact-name"
                        value={form.name}
                        onChange={update('name')}
                        onBlur={() => form.name && checkField('name')}
                        autoComplete="name"
                        placeholder="Juan Dela Cruz"
                        aria-invalid={Boolean(errors.name)}
                        aria-describedby={errors.name ? 'contact-name-error' : undefined}
                      />
                    </Field>
                    <Field id="contact-email" label="Email address" error={errors.email}>
                      <input
                        id="contact-email"
                        type="email"
                        value={form.email}
                        onChange={update('email')}
                        onBlur={() => form.email && checkField('email')}
                        autoComplete="email"
                        placeholder="juan@gmail.com"
                        aria-invalid={Boolean(errors.email)}
                        aria-describedby={errors.email ? 'contact-email-error' : undefined}
                      />
                    </Field>
                  </div>

                  <Field id="contact-topic" label="Topic">
                    <select id="contact-topic" value={form.topic} onChange={update('topic')}>
                      {TOPICS.map((topic) => <option key={topic}>{topic}</option>)}
                    </select>
                  </Field>

                  <Field id="contact-message" label="Message" error={errors.message}>
                    <textarea
                      id="contact-message"
                      rows="5"
                      maxLength={1500}
                      value={form.message}
                      onChange={update('message')}
                      onBlur={() => form.message && checkField('message')}
                      placeholder="How can we help? For orders, please include your order number."
                      aria-invalid={Boolean(errors.message)}
                      aria-describedby={errors.message ? 'contact-message-error' : undefined}
                    />
                    <span className="contact-form__count">{form.message.length} / 1500</span>
                  </Field>

                  <button type="submit" className="btn page-btn page-btn--primary contact-form__submit">
                    Send Message
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. SAGE: FAQ + Our Location */}
      <section className="page-band page-band--sage-alt help ag-pattern ag-pattern--alt">
        <div className="page-wrap help__grid">
          <div className="faq">
            <div className="page-head">
              <h2>Frequently Asked Questions</h2>
            </div>
            {FAQS.map((item) => (
              <details key={item.question} className="faq__item">
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>

          <div className="location">
            <div className="page-head">
              <h2>Our Location</h2>
              <p>{CONTACT.address}</p>
            </div>
            <a href={CONTACT.mapLink} target="_blank" rel="noreferrer" className="location__map">
              <img src="/images/contact/map.jpg" alt={`Map showing ${CONTACT.address}`} />
              <span className="location__open">Open in Google Maps ↗</span>
            </a>
            <p className="location__credit">Map data © Google</p>
          </div>
        </div>
      </section>

      {/* 4. PHOTO: Ready to shop (subscribe box removed: decision F4, no newsletter) */}
      <section className="shop-banner blend-top">
        <div className="page-wrap shop-banner__text">
          <h2>Ready to shop fresh products?</h2>
          {/* Figma: "Add to your favorites to the cart" */}
          <p>Add your favorites to the cart and support local farmers today!</p>
          <Link to="/products" className="btn page-btn page-btn--primary">
            Shop Now <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  )
}

function Field({ id, label, error, children }) {
  return (
    <div className={error ? 'contact-field has-error' : 'contact-field'}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p className="contact-field__error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}
