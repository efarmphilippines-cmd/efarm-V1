import { Link } from 'react-router'
import './AuthScreen.css'

// Shared frame for the Login and Register pages (Figma: Login Page / Registration Page,
// Consumer and Farmer versions). Left side: logo, welcome text and 3 feature cards.
// Right side: the green glass form card passed in as children.
const FEATURES = [
  { title: 'Fresh & Quality', text: 'Direct from local farmers to your doorstep.', icon: '/images/auth/feature-fresh.png' },
  { title: 'Safe & Secure', text: 'Verified users and secure transactions.', icon: '/images/auth/feature-secure.png' },
  { title: 'Support Local', text: 'Empowering farmers, strengthening communities.', icon: '/images/auth/feature-local.png' },
]

export default function AuthScreen({ role = 'consumer', titleTop, titleBefore = '', titleHighlight, lead, children }) {
  // Farmer screens use a different background photo in Figma
  return (
    <div className={role === 'farmer' ? 'auth auth--farmer' : 'auth'}>
      <div className="auth__frame">
        <div className="auth__side">
          <Link to="/" className="auth__logo" aria-label="eFarm home">
            <img src="/images/auth/logo-large.png" alt="eFarm" />
          </Link>
          <h1 className="auth__welcome">
            {titleTop}
            <br />
            {titleBefore}
            <span>{titleHighlight}</span>
          </h1>
          <p className="auth__lead">{lead}</p>
          <ul className="auth__features">
            {FEATURES.map((feature) => (
              <li key={feature.title}>
                <img src={feature.icon} alt="" />
                <div>
                  <h2>{feature.title}</h2>
                  <p>{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="auth__card">{children}</div>
      </div>
    </div>
  )
}

// One labelled input box with its icon and error message
export function AuthField({ id, label, icon, error, ...inputProps }) {
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className={error ? 'auth-field__box has-error' : 'auth-field__box'}>
        <img src={icon} alt="" />
        <input id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...inputProps} />
      </div>
      {error && <p className="auth-field__error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}

// The "Farmers / Consumer" round buttons at the bottom of every form
export function RoleSwitch({ role, onChange }) {
  return (
    <fieldset className="role-switch">
      <legend className="sr-only">I am a</legend>
      {[
        { value: 'farmer', label: 'Farmers' },
        { value: 'consumer', label: 'Consumer' },
      ].map((option) => (
        <label key={option.value} className={role === option.value ? 'is-on' : ''}>
          <input
            type="radio"
            name="role"
            value={option.value}
            checked={role === option.value}
            onChange={() => onChange(option.value)}
          />
          <span className="role-switch__dot" aria-hidden="true" />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}

// Tractor icon from the free Lucide icon set (ISC licence), same as Figma "lucide:tractor"
export function TractorIcon() {
  return (
    <svg className="auth-tractor" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m10 11 11 .9a1 1 0 0 1 .8 1.1l-.665 4.158a1 1 0 0 1-.988.842H20" />
      <path d="M16 18h-5" />
      <path d="M18 5a1 1 0 0 0-1 1v5.573" />
      <path d="M3 4h8.129a1 1 0 0 1 .99.863L13 11.246" />
      <path d="M4 11V4" />
      <path d="M7 15h.01" />
      <path d="M8 10.1V4" />
      <circle cx="18" cy="18" r="2" />
      <circle cx="7" cy="15" r="5" />
    </svg>
  )
}
