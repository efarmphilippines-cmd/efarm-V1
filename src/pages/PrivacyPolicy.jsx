import { useEffect } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { CONTACT } from '../data/contact'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import './PrivacyPolicy.css'

// Privacy Policy (public) — /privacy. Works for visitors, buyers, farmers and admins.
// Every statement below describes what the eFarm website ACTUALLY does today (checked against the code
// and the Supabase SQL files). Items that only the eFarm team can decide are NOT invented here — see
// "TO CONFIRM" in INSTALL-v36.md (privacy contact person, how many years records are kept, the Supabase
// region, legal review). Update UPDATED when the wording changes.
export const PRIVACY_UPDATED = 'November 9, 2026'
const TITLE = 'Privacy Policy · eFarm'
const DESCRIPTION = 'How eFarm collects, uses, shares, stores and protects the personal information of buyers and farmers, and how to exercise your rights under the Philippine Data Privacy Act of 2012.'

const SECTIONS = [
  ['collect', 'Information We Collect'],
  ['use', 'How We Use Your Information'],
  ['sharing', 'Information Sharing'],
  ['payment', 'Payment Information'],
  ['security', 'Data Storage and Security'],
  ['retention', 'Data Retention'],
  ['rights', 'Your Rights and Account Management'],
  ['storage', 'Cookies and Browser Storage'],
  ['updates', 'Policy Updates'],
  ['contact', 'Contact Information'],
]

function usePageMeta(title, description) {
  useEffect(() => {
    const oldTitle = document.title
    let meta = document.querySelector('meta[name="description"]')
    const created = !meta
    if (!meta) {
      meta = document.createElement('meta')
      meta.setAttribute('name', 'description')
      document.head.appendChild(meta)
    }
    const oldDescription = meta.getAttribute('content')
    document.title = title
    meta.setAttribute('content', description)
    return () => {
      document.title = oldTitle
      if (created) meta.remove()
      else meta.setAttribute('content', oldDescription || '')
    }
  }, [title, description])
}

function Section({ id, n, title, children }) {
  return (
    <section id={`privacy-${id}`} className="pp-section" aria-labelledby={`privacy-${id}-h`}>
      <h2 id={`privacy-${id}-h`}><span className="pp-num" aria-hidden="true">{n}</span>{title}</h2>
      {children}
    </section>
  )
}

export default function PrivacyPolicy() {
  const { session } = useAuth()
  usePageMeta(TITLE, DESCRIPTION)
  useEffect(() => { window.scrollTo?.(0, 0) }, [])
  const jump = (id) => document.getElementById(`privacy-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="cf-page">
      <div className="cf-shell pp">
        <header className="pp-head">
          <p className="pp-kicker">eFarm</p>
          <h1>Privacy Policy</h1>
          <p className="pp-lede">
            eFarm is an online marketplace that connects buyers with local farmers in San Fabian, Pangasinan. This policy explains
            what personal information we collect, why we need it, who can see it, and how you can contact us about it.
          </p>
          <p className="pp-updated">Last updated: {PRIVACY_UPDATED}</p>
        </header>

        <aside className="cf-card pp-short" aria-label="Privacy in short">
          <h2>In short</h2>
          <ul>
            <li>We only collect what we need to run accounts, orders, payment checks, refunds and farmer verification.</li>
            <li>We do not sell your information, and the website has no advertising or analytics trackers.</li>
            <li>eFarm does not process payments. We never ask for your GCash PIN, MPIN or one-time codes.</li>
            <li>Valid IDs and payment receipts are kept in private storage that only the people who need them can open.</li>
          </ul>
        </aside>

        <nav className="cf-card pp-toc" aria-label="On this page">
          <h2>On this page</h2>
          <ol>
            {SECTIONS.map(([id, label]) => (
              <li key={id}><button type="button" className="pp-toc__link" onClick={() => jump(id)}>{label}</button></li>
            ))}
          </ol>
        </nav>

        <article className="cf-card pp-body">
          <Section id="collect" n={1} title="Information We Collect">
            <p>We collect information that you give us when you use eFarm, and information that is created when you place or manage orders.</p>
            <h3>Account and profile</h3>
            <ul>
              <li>Your name, email address, contact number and account type (buyer or farmer).</li>
              <li>Your password, which is handled by our sign-in provider (Supabase Auth). eFarm does not see or keep it in plain text.</li>
              <li>An optional profile photo. Farmers may also add their age and choose whether it is shown publicly.</li>
            </ul>
            <h3>Delivery address and location</h3>
            <ul>
              <li>Your delivery address, delivery instructions, and the map pin you place for your location.</li>
              <li>The contact name and number you give for each order.</li>
            </ul>
            <h3>Orders and transactions</h3>
            <ul>
              <li>The products, quantities, prices and totals of your orders, the delivery or pick-up option, order notes, and each change of order status with its date and time.</li>
              <li>E-receipt numbers and the record of emails we sent about your orders.</li>
            </ul>
            <h3>Payment details</h3>
            <ul>
              <li>The payment method you choose, the GCash reference number you type, and the photo of your payment receipt if you upload one.</li>
              <li>For farmers: the GCash number, account name and QR code that buyers use to pay them.</li>
              <li>Refund amounts and refund reference numbers recorded by the farmer or eFarm.</li>
            </ul>
            <h3>Refunds, reports, ratings and messages</h3>
            <ul>
              <li>What you write in refund requests and problem reports, and any photos or files you attach.</li>
              <li>Your product ratings and review comments.</li>
              <li>The Contact page opens your own email app. Your message goes straight to our email inbox; the website itself does not save it.</li>
            </ul>
            <h3>Farmer accounts</h3>
            <ul>
              <li>Farm name, farm location (barangay, city and province), farm details, product listings and product photos.</li>
              <li>A photo of a valid ID, which we use only to verify that the farmer is real before they can sell.</li>
            </ul>
          </Section>

          <Section id="use" n={2} title="How We Use Your Information">
            <ul>
              <li><strong>Accounts:</strong> to create and manage your account, let you sign in, and show your profile where it is needed.</li>
              <li><strong>Orders:</strong> to place your order with the right farmer, and let the farmer confirm, prepare and update it.</li>
              <li><strong>Deliveries and pick-ups:</strong> to tell the farmer where to deliver, or tell you where and when to pick up.</li>
              <li><strong>Payments:</strong> to let the farmer or an eFarm admin check your GCash reference and receipt before an order is marked paid, and to issue e-receipts.</li>
              <li><strong>Refunds and problem reports:</strong> to review what happened with the buyer and the farmer and record the outcome.</li>
              <li><strong>Notifications:</strong> to show order updates in your eFarm notifications and to email you about important order events (for example, an order confirmed or completed, a refund recorded, or a new order for a farmer).</li>
              <li><strong>Farmer verification:</strong> to check a farmer's valid ID before they can sell, so buyers only order from approved farmers.</li>
              <li><strong>Ratings:</strong> to show reviews on products and farmer profiles.</li>
              <li><strong>Safety and improvement:</strong> to keep the website working and secure, prevent misuse, and keep a record of important admin actions (such as payment checks and account changes) for accountability.</li>
            </ul>
          </Section>

          <Section id="sharing" n={3} title="Information Sharing">
            <p>We share information only with the people and services that need it to complete a transaction or run the website. <strong>We do not sell your personal information</strong> or share it for advertising.</p>
            <h3>Between buyers and farmers</h3>
            <ul>
              <li>When you place an order, <strong>only the farmer of that order</strong> can see your name, contact number, delivery address, map pin and instructions, the order details, and the payment reference and receipt you send for it. Other farmers cannot see your order.</li>
              <li>A buyer sees the farm name and the farmer's GCash payment details only for their own orders.</li>
              <li>Farmer profiles (farm name, general farm location, products and ratings) are public. A farmer's age is shown only if the farmer turns that on.</li>
              <li>Reviews are public and show only your first name and last initial.</li>
            </ul>
            <h3>eFarm administrators</h3>
            <p>Authorized eFarm admins can see account, order, payment, refund, report and verification information when they need it to verify farmers, check payments, resolve problems or manage accounts. Important admin actions are recorded.</p>
            <h3>Service providers that run the website</h3>
            <ul>
              <li><strong>Supabase</strong> hosts our database, sign-in system and file storage.</li>
              <li><strong>Vercel</strong> hosts the website and the server function that sends our emails.</li>
              <li><strong>Google (Gmail)</strong> delivers our emails, so it handles your email address and the order details in the message.</li>
              <li><strong>Mapbox</strong> receives the address text you search for and the map area you view, so it can find the location and show the map.</li>
              <li>Weather on the Harvest page comes from <strong>Open-Meteo</strong> for a fixed location in San Fabian; no personal information is sent.</li>
            </ul>
            <p>We may also disclose information when the law or a lawful order requires it.</p>
          </Section>

          <Section id="payment" n={4} title="Payment Information">
            <ul>
              <li>eFarm does not process or hold payments. GCash payments are made in your own GCash app, and cash is paid directly to the farmer.</li>
              <li>For a GCash order, eFarm records the reference number you type and the receipt photo you upload. The farmer of the order (or an eFarm admin) compares them with their GCash account before marking the order paid. A reference or receipt alone does not mark an order as paid.</li>
              <li>Receipt photos, farmers' GCash QR codes and valid IDs are stored in <strong>private</strong> storage. They are shown through temporary links that expire, and only to the people allowed to see them.</li>
              <li>We do not collect or store your GCash PIN or MPIN, one-time codes, card numbers or bank log-in details. Never send these to anyone, including eFarm.</li>
            </ul>
          </Section>

          <Section id="security" n={5} title="Data Storage and Security">
            <ul>
              <li>Your information is stored in our Supabase database and file storage. Our providers may store or process data on servers outside the Philippines.</li>
              <li>Database access rules (row level security) limit each account to its own records. For example, buyers can only open their own orders, refunds and reviews, and farmers only the orders and sales for their own products.</li>
              <li>The website is served over a secure (HTTPS) connection. Passwords are managed by Supabase Auth, and private keys for our database and email service are kept on the server, never in the website code.</li>
              <li>Only approved farmers can sell, and only authorized admins can verify payments, IDs and refunds.</li>
            </ul>
            <p>We work to protect your information, but <strong>no website or online service can be guaranteed 100% secure</strong>. Please keep your password private, and contact us right away if you think someone else has used your account.</p>
          </Section>

          <Section id="retention" n={6} title="Data Retention">
            <ul>
              <li>We keep your account information while your account is open.</li>
              <li>Order, payment, refund and receipt records are kept for legitimate recordkeeping, for example to settle questions or disputes about past transactions and to meet legal requirements.</li>
              <li>Closing or deleting an account does <strong>not</strong> automatically delete the history of orders made with it. If an account has past orders, we remove the personal details we can (such as the name, contact number, address and photos) and keep the transaction records without them. An account with no orders can be removed completely.</li>
              <li>A farmer's valid ID is kept while the farmer account exists, so the verification can be checked.</li>
            </ul>
          </Section>

          <Section id="rights" n={7} title="Your Rights and Account Management">
            <h3>Updating your information</h3>
            <p>
              You can update your name, contact number, address, map pin and profile photo yourself in{' '}
              {session ? <Link to="/account" className="cf-link">My Account</Link> : 'My Account after you log in'}. Farmers update their farm details and GCash payment details in their Farmer Profile and Settings.
              For anything you cannot change yourself (such as your email address), or to close your account, contact us using the details below.
            </p>
            <h3>Your rights under the Data Privacy Act of 2012</h3>
            <p>Under the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), you have the right to:</p>
            <ul className="pp-rights">
              <li><strong>Be informed</strong> about how your personal information is collected and used (this policy).</li>
              <li><strong>Access</strong> the personal information we hold about you.</li>
              <li><strong>Correct</strong> information that is wrong or out of date.</li>
              <li><strong>Object</strong> to processing, and <strong>withdraw consent</strong> where processing is based on consent.</li>
              <li>Ask us to <strong>erase or block</strong> information that is no longer needed or was processed unlawfully.</li>
              <li><strong>Data portability</strong>: get a copy of your information in a commonly used electronic format.</li>
              <li><strong>Claim damages</strong> for harm caused by inaccurate, incomplete or unlawfully processed information.</li>
              <li><strong>File a complaint</strong> with the National Privacy Commission.</li>
            </ul>
            <p>
              To make a request, email us from the address registered to your account (or tell us how we can confirm it is you).
              Some records may need to be kept even after a request, as explained under Data Retention; if so, we will tell you which records and why.
            </p>
          </Section>

          <Section id="storage" n={8} title="Cookies and Browser Storage">
            <ul>
              <li>eFarm does not use advertising cookies or analytics trackers.</li>
              <li>The website uses your browser's storage to keep you signed in (on this device until you log out if you choose “Remember me”, otherwise until you close the browser) and to remember your cart.</li>
              <li>When a map is shown, Mapbox receives the usual technical information that any website receives when it loads the map, such as your IP address.</li>
            </ul>
            <p>You can clear this storage at any time in your browser settings; you will then be logged out and your cart will be emptied.</p>
          </Section>

          <Section id="updates" n={9} title="Policy Updates">
            <p>
              We may update this policy when the website or the law changes. The latest version will always be published on this page, with
              the date it was last updated at the top. Please check this page from time to time.
            </p>
          </Section>

          <Section id="contact" n={10} title="Contact Information">
            <p>For questions about this policy or your personal information, or to make a privacy request, contact eFarm:</p>
            <dl className="pp-contact">
              <div><dt>Email</dt><dd><a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></dd></div>
              <div><dt>Phone</dt><dd><a href={CONTACT.phoneLink}>{CONTACT.phoneDisplay}</a></dd></div>
              <div><dt>Address</dt><dd>{CONTACT.address}</dd></div>
              <div><dt>Hours</dt><dd>{CONTACT.hours}</dd></div>
            </dl>
            <p className="pp-more">See also our <Link to="/policy/cancellation" className="cf-link">Cancellation Policy</Link> and <Link to="/contact" className="cf-link">Contact page</Link>.</p>
          </Section>
        </article>
      </div>
    </div>
  )
}
