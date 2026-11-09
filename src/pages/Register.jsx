import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import AuthScreen, { AuthField, TractorIcon, BasketIcon, ArrowLeft, PasswordChecklist } from '../components/AuthScreen'
import { checkName, checkEmail, checkPhone, checkShopName, checkNewPassword, checkConfirm } from '../lib/validate'
import { supabase } from '../lib/supabase'
import { useAuth, homeFor, friendlyAuthError } from '../context/AuthContext'
import { afterSignIn } from '../lib/profileSetup'

// Register page, in two steps:
//   Step 1  /register                      → choose Farmer or Consumer (two cards), then Continue
//   Step 2  /register?role=…&step=details  → the form for that account type
// /register?role=farmer (for example from the Farmers page) opens step 1 with Farmer already chosen.
// Farmers fill in Shop Name too; consumers do not. Everything else is the same as before.
// Only Buyers (consumers) and Farmers can sign up here (decision D2). Admin accounts are never
// created from this page, and farmer accounts wait for admin approval.
const EMPTY = { name: '', email: '', phone: '', shop: '', password: '', confirm: '' }

const ACCOUNT_TYPES = [
  {
    value: 'farmer',
    title: 'Farmer',
    text: 'Sell your palay, mais, monggo and mani through eFarm. New farmers upload a valid ID and are approved by an eFarm admin.',
    Icon: TractorIcon,
  },
  {
    value: 'consumer',
    title: 'Consumer',
    text: 'Browse and buy fresh produce directly from local farmers, and track your orders.',
    Icon: BasketIcon,
  },
]

export default function Register() {
  const [searchParams, setSearchParams] = useSearchParams()
  const roleParam = searchParams.get('role')
  const chosen = roleParam === 'farmer' || roleParam === 'consumer' ? roleParam : ''
  const onForm = Boolean(chosen) && searchParams.get('step') === 'details'

  const { session, profile, loading } = useAuth()

  // Already logged in? No need to register again.
  if (!loading && session && profile) {
    // (a new consumer is taken to Profile Setup first)
    return <Navigate to={afterSignIn(profile, '', homeFor(profile))} replace />
  }

  if (!onForm) {
    return (
      <ChooseAccount
        chosen={chosen}
        onChoose={(value) => setSearchParams(new URLSearchParams({ role: value }), { replace: true })}
        onContinue={() => setSearchParams(new URLSearchParams({ role: chosen, step: 'details' }))}
      />
    )
  }
  return <RegisterForm role={chosen} onBack={() => setSearchParams(new URLSearchParams({ role: chosen }))} />
}

// ---------- Step 1: Farmer or Consumer ----------
function ChooseAccount({ chosen, onChoose, onContinue }) {
  return (
    <AuthScreen
      wide
      titleTop="Join"
      titleHighlight="eFarm!"
      lead="Create an account to buy fresh produce or to sell your harvest in the eFarm Marketplace."
    >
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (chosen) onContinue()
        }}
      >
        <div className="auth-form__head">
          <p className="auth-step">Step 1 of 2</p>
          <h2>
            Choose your account type
            <img src="/images/auth/icon-sprout.png" alt="" className="auth-sprout" />
          </h2>
          <p>Pick the one that fits you. You can go back and change it before you sign up.</p>
        </div>

        <fieldset className="account-types">
          <legend className="sr-only">Account type</legend>
          {ACCOUNT_TYPES.map(({ value, title, text, Icon }) => (
            <label key={value} className={chosen === value ? 'account-type is-selected' : 'account-type'}>
              <input
                type="radio"
                name="account-type"
                value={value}
                checked={chosen === value}
                onChange={() => onChoose(value)}
                className="account-type__input"
              />
              <span className="account-type__check" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="14" height="14"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </span>
              <span className="account-type__icon"><Icon /></span>
              <span className="account-type__title">{title}</span>
              <span className="account-type__text">{text}</span>
            </label>
          ))}
        </fieldset>

        <div className="auth-form__buttons">
          <button type="submit" className="auth-btn auth-btn--wide" disabled={!chosen}>
            {chosen ? `Continue as ${chosen === 'farmer' ? 'Farmer' : 'Consumer'}` : 'Choose an account type'}
          </button>
        </div>

        <p className="auth-privacy">
          Read how eFarm handles your information in our <Link to="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>.
        </p>
        <p className="auth-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </AuthScreen>
  )
}

// ---------- Step 2: the form for the chosen account type ----------
function RegisterForm({ role, onBack }) {
  const isFarmer = role === 'farmer'
  const navigate = useNavigate()
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  // Typing in a box clears that box's old error message
  function update(field) {
    return (event) => {
      setForm({ ...form, [field]: event.target.value })
      if (errors[field]) setErrors({ ...errors, [field]: '' })
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const found = {
      name: checkName(form.name),
      email: checkEmail(form.email),
      phone: checkPhone(form.phone),
      shop: isFarmer ? checkShopName(form.shop) : '',
      password: checkNewPassword(form.password),
      confirm: checkConfirm(form.password, form.confirm),
    }
    setErrors(found)
    setNotice(null)
    if (Object.values(found).some(Boolean)) {
      const first = Object.keys(found).find((key) => found[key])
      document.getElementById(`reg-${first}`)?.focus()
      return
    }
    if (!supabase) {
      setNotice({ type: 'error', text: 'The website is not connected to the database (.env.local is missing).' })
      return
    }

    setBusy(true)
    // Supabase Auth stores the password safely (hashed). Our own tables never store it.
    // The role sent here is only a REQUEST: the database turns anything other than
    // "buyer" or "farmer" into "buyer", and farmers always start as "pending".
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          full_name: form.name.trim(),
          role: isFarmer ? 'farmer' : 'buyer',
          contact_number: form.phone.replace(/[\s-]/g, ''),
          farm_name: isFarmer ? form.shop.trim() : null,
        },
      },
    })
    setBusy(false)

    if (error) {
      setNotice({ type: 'error', text: friendlyAuthError(error) })
      return
    }
    // Supabase hides whether an email is already used; an empty identities list means it is.
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      setNotice({ type: 'error', text: 'An account with this email already exists. Please sign in instead.' })
      return
    }

    // Email confirmation OFF: Supabase logs the new user in straight away
    if (data.session) {
      navigate(isFarmer ? '/farmer/verify' : '/account/setup', { replace: true }) // consumers: complete the profile next
      return
    }

    // Email confirmation ON (Supabase default): they must click the link in their email first
    setForm(EMPTY)
    setNotice({
      type: 'ok',
      text: isFarmer
        ? `Almost done! We sent a confirmation link to ${form.email.trim()}. After you confirm, log in and upload a valid government ID. An eFarm admin will review it before you can sell.`
        : `Almost done! We sent a confirmation link to ${form.email.trim()}. Open it to activate your account, then sign in. (Check Spam too.)`,
    })
  }

  return (
    <AuthScreen
      role={role}
      titleTop="Welcome,"
      titleHighlight={isFarmer ? 'Farmers!' : 'Consumers!'}
      lead={
        isFarmer
          ? 'Create an account and become part of the growing eFarm Marketplace community.'
          : 'Create an account and discover fresh products through the eFarm Marketplace.'
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <button type="button" className="auth-back-link auth-back-link--top" onClick={onBack}>
          <ArrowLeft /> Change account type
        </button>

        <div className="auth-form__head">
          <p className="auth-step">Step 2 of 2</p>
          <h2>
            {isFarmer ? 'Create a Farmer Account' : 'Create a Consumer Account'}
            <img src="/images/auth/icon-sprout.png" alt="" className="auth-sprout" />
          </h2>
          <span className="auth-type-chip">
            {isFarmer ? <TractorIcon /> : <BasketIcon />}
            {isFarmer ? 'Farmer account' : 'Consumer account'}
          </span>
        </div>

        <AuthField id="reg-name" label="Full name" icon="/images/auth/icon-name.png" autoComplete="name"
          placeholder="Enter your full name" value={form.name} onChange={update('name')} error={errors.name} />
        <AuthField id="reg-email" label="Email Address" icon="/images/auth/icon-email.png" type="email" autoComplete="email"
          placeholder="Enter your email address" value={form.email} onChange={update('email')} error={errors.email} />
        <AuthField id="reg-phone" label="Contact Number" icon="/images/auth/icon-phone.png" type="tel" autoComplete="tel"
          placeholder="Enter your contact number" value={form.phone} onChange={update('phone')} error={errors.phone} />
        {isFarmer && (
          <AuthField id="reg-shop" label="Shop Name" icon="/images/auth/icon-shop.png" autoComplete="organization"
            placeholder="Enter your shop name or farm name" value={form.shop} onChange={update('shop')} error={errors.shop} />
        )}
        <AuthField id="reg-password" label="Password" icon="/images/auth/icon-password.png" type="password" autoComplete="new-password"
          placeholder="Create a password" value={form.password} onChange={update('password')} error={errors.password} />
        <PasswordChecklist id="reg-password-rules" password={form.password} confirm={form.confirm} />
        <AuthField id="reg-confirm" label="Confirm Password" icon="/images/auth/icon-confirm.png" type="password" autoComplete="new-password"
          placeholder="Confirm your password" value={form.confirm} onChange={update('confirm')} error={errors.confirm} />

        <div className="auth-form__buttons">
          <button type="submit" className="auth-btn auth-btn--wide" disabled={busy}>
            {busy ? 'Creating account…' : isFarmer ? 'Create Farmer Account' : 'Create Consumer Account'}
          </button>
        </div>

        {notice && (
          <p className={notice.type === 'error' ? 'auth-notice auth-notice--error' : 'auth-notice'} role="alert">
            {notice.text}
          </p>
        )}

        <p className="auth-privacy">
          Read how eFarm handles your information in our <Link to="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>.
        </p>
        <p className="auth-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </AuthScreen>
  )
}
