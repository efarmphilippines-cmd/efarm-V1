import { Link } from 'react-router'
import { CONTACT } from '../data/contact'
import './Footer.css'

// Site footer used on every public page (shared through Layout.jsx).
// UI refresh: rolling farm hills (wave) on top, dark forest-green gradient, four compact columns,
// and one bottom row for copyright and legal text.
// Contact details come from data/contact.js, so the footer and the Contact page always match.
// eFarm has no social media accounts yet, so no social icons are shown (none are made up).
const QUICK_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Products', to: '/products' },
  { label: 'Farmers', to: '/farmers' },
  { label: 'About Us', to: '/about' },
  { label: 'Contact', to: '/contact' },
]

export default function Footer() {
  const year = new Date().getFullYear()

  return (
    <footer className="site-footer">
      {/* Rolling hills: three soft layers, drawn with SVG so they scale to any screen width */}
      <div className="site-footer__hills" aria-hidden="true">
        <svg className="site-footer__hill site-footer__hill--back" viewBox="0 0 2880 120" preserveAspectRatio="none">
          <path d="M0 70 C 240 20 480 20 720 58 S 1200 100 1440 60 C 1680 20 1920 20 2160 58 S 2640 100 2880 60 V120 H0 Z" />
        </svg>
        <svg className="site-footer__hill site-footer__hill--mid" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <path d="M0 88 C 180 46 360 38 560 70 S 940 110 1140 78 S 1360 46 1440 56 V120 H0 Z" />
        </svg>
        <svg className="site-footer__hill site-footer__hill--front" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <path d="M0 100 C 300 66 560 62 800 86 S 1240 118 1440 80 V120 H0 Z" />
        </svg>
        {/* a few young plants growing on the middle hill */}
        <svg className="site-footer__sprouts" viewBox="0 0 120 40">
          <g>
            <path d="M14 40 V24" /><path d="M14 27 C 6 26 4 20 5 17 C 11 18 14 22 14 27 Z" /><path d="M14 25 C 22 24 24 18 23 15 C 17 16 14 20 14 25 Z" />
            <path d="M56 40 V20" /><path d="M56 23 C 47 22 45 15 46 12 C 52 13 56 18 56 23 Z" /><path d="M56 21 C 65 20 67 13 66 10 C 60 11 56 16 56 21 Z" />
            <path d="M98 40 V26" /><path d="M98 29 C 91 28 89 23 90 20 C 95 21 98 25 98 29 Z" /><path d="M98 27 C 105 26 107 21 106 18 C 101 19 98 23 98 27 Z" />
          </g>
        </svg>
      </div>

      <div className="site-footer__body">
        <div className="site-footer__wrap site-footer__grid">
          <div className="site-footer__brand">
            <Link to="/" className="site-footer__logo" aria-label="eFarm home">
              <img src="/images/logo.png" alt="eFarm" width="60" height="60" />
            </Link>
            <p>
              A digital marketplace connecting local farmers directly with consumers for fresher and more affordable products.
            </p>
            <p className="site-footer__tagline">Supporting the farmers of Sitio Gardunio, San Fabian.</p>
          </div>

          <nav className="site-footer__col" aria-label="Footer">
            <h2>Quick Links</h2>
            <ul>
              {QUICK_LINKS.map((link) => (
                <li key={link.to}><Link to={link.to}>{link.label}</Link></li>
              ))}
            </ul>
          </nav>

          <div className="site-footer__col">
            <h2>Working Time</h2>
            <ul className="site-footer__plain">
              <li><span>Mon – Fri</span> 9:00am – 5:00pm</li>
              <li><span>Saturday</span> 10:00am – 6:00pm</li>
              <li><span>Sunday</span> Closed</li>
            </ul>
          </div>

          <div className="site-footer__col">
            <h2>Contact Us</h2>
            <ul className="site-footer__contact-list">
              <li>
                <Icon d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
                <a href={CONTACT.phoneLink}>{CONTACT.phoneDisplay}</a>
              </li>
              <li>
                <Icon d="M4 6h16v12H4z M4.5 6.5l7.5 6 7.5-6" />
                <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
              </li>
              <li>
                <Icon d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5" />
                <a href={CONTACT.mapLink} target="_blank" rel="noreferrer">Sitio Gardunio, Brgy. Binday, San Fabian, Pangasinan</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="site-footer__wrap site-footer__bottom">
          <p>
            © {year} <Link to="/" className="site-footer__brand-link">eFarm</Link>. All rights reserved.
          </p>
          <p className="site-footer__legal">
            <span>Terms &amp; Conditions</span>
            <span aria-hidden="true">·</span>
            <Link to="/privacy" className="site-footer__legal-link">Privacy Policy</Link>
          </p>
        </div>
      </div>
    </footer>
  )
}

function Icon({ d }) {
  return (
    <span className="site-footer__icon" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24"><path d={d} /></svg>
    </span>
  )
}
