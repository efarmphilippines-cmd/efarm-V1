import { Link } from 'react-router'
import './Footer.css'

// Site footer used on every public page.
// Figma frame: Products > Footer (node 120:653).
export default function Footer() {
  const year = new Date().getFullYear()

  return (
    <footer className="site-footer">
      {/* Yellow contact strip */}
      <div className="site-footer__strip">
        <div className="container site-footer__contacts">
          <a href="tel:+639763525009" className="site-footer__contact">
            <img src="/images/icon-phone.png" alt="" width="36" height="36" />
            <span>+ (63) 976 352 5009</span>
          </a>
          <a href="mailto:423003222@ntc.edu.ph" className="site-footer__contact">
            <img src="/images/icon-mail.png" alt="" width="36" height="36" />
            <span>423003222@ntc.edu.ph</span>
          </a>
        </div>
      </div>

      <div className="container site-footer__main">
        <div className="site-footer__brand">
          <img src="/images/logo.png" alt="eFarm" width="155" height="155" />
          <p>
            A digital marketplace connecting local farmers directly with consumers for fresher and more
            affordable products.
          </p>
        </div>

        <div className="site-footer__content">
          <h2 className="site-footer__title">A Digital Marketplace Supporting Local Farmers and Communities.</h2>

          <div className="site-footer__columns">
            <div>
              <h3>Useful Link</h3>
              <ul>
                <li><Link to="/about">Company</Link></li>
                <li><Link to="/about">About</Link></li>
                <li><Link to="/contact">Contact</Link></li>
              </ul>
            </div>
            <div>
              <h3>Working Time</h3>
              <ul>
                <li>Mon - Fri: 9.00am - 5.00pm</li>
                <li>Saturday: 10.00am - 6.00pm</li>
                <li>Sunday Closed</li>
              </ul>
            </div>
            <div>
              <h3>Our Address</h3>
              {/* Placeholder text copied from Figma. Replace with the real address (see doc, F8). */}
                 <address>
                Sitio Gardunio, Brgy. Binday,
                <br />
                San Fabian, Pangasinan, Philippines
              </address>
            </div>
          </div>

          <div className="site-footer__bottom">
            <p className="site-footer__legal">
              <span>Terms &amp; Conditions</span>
              <span className="site-footer__divider" aria-hidden="true" />
              <span>Privacy Policy</span>
            </p>
            <p>
              Copyright © {year} <Link to="/" className="site-footer__brand-link">eFarm</Link>, All Rights Reserved.
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}
