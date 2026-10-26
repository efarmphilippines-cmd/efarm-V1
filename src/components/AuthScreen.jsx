import { useState } from 'react'
import { Link } from 'react-router'
import { PASSWORD_RULES } from '../lib/validate'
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
export function AuthField({ id, label, icon, error, type, ...inputProps }) {
  // Password boxes get an eye button so people can check what they typed
  const isPassword = type === 'password'
  const [shown, setShown] = useState(false)
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className={error ? 'auth-field__box has-error' : 'auth-field__box'}>
        <img src={icon} alt="" />
        <input id={id} type={isPassword && shown ? 'text' : type} aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined} {...inputProps} />
        {isPassword && (
          <button type="button" className="auth-field__eye" onClick={() => setShown((s) => !s)}
            aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={shown}
            title={shown ? 'Hide password' : 'Show password'}>
            {shown ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        )}
      </div>
      {error && <p className="auth-field__error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}

// Live password checklist (Register and Reset Password).
// Hidden until the person starts typing a password. A bar shows how many rules are met
// (Weak / Medium / Strong) and each rule turns from a grey X to a green check.
// "Passwords match" is added once something is typed in the confirm box.
const STRENGTH = [
  { label: 'Weak', tone: 'weak' },
  { label: 'Weak', tone: 'weak' },
  { label: 'Medium', tone: 'medium' },
  { label: 'Strong', tone: 'strong' },
]

export function PasswordChecklist({ id, password, confirm }) {
  if (!password) return null
  const rules = PASSWORD_RULES.map((rule) => ({ key: rule.id, label: rule.label, met: rule.test(password) }))
  const metCount = rules.filter((r) => r.met).length
  const strength = STRENGTH[metCount]
  const items = confirm ? [...rules, { key: 'match', label: 'Passwords match', met: password === confirm }] : rules
  return (
    <div className={`password-checklist password-checklist--${strength.tone}`} id={id}>
      <div className="password-checklist__bar" aria-hidden="true">
        <span style={{ width: `${Math.max(metCount, 1) / PASSWORD_RULES.length * 100}%` }} />
      </div>
      <p className="password-checklist__title" aria-live="polite">
        {strength.label} password.{metCount < PASSWORD_RULES.length ? ' Must contain:' : ''}
      </p>
      <ul aria-label="Password requirements">
        {items.map((item) => (
          <li key={item.key} className={item.met ? 'is-met' : ''}>
            <span className="password-checklist__mark" aria-hidden="true">{item.met ? '✓' : '✕'}</span>
            {item.label}
            <span className="sr-only">{item.met ? ' (done)' : ' (not yet)'}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Eye icons from the free Lucide icon set (ISC licence)
function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c4.29 0 8.03 2.6 9.94 6.65a1 1 0 0 1 0 .7 10.8 10.8 0 0 1-1.44 2.49" />
      <path d="M14.08 14.16a3 3 0 0 1-4.17-4.17" />
      <path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14" />
      <path d="m2 2 20 20" />
    </svg>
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
