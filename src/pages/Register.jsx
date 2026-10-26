import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import AuthScreen, { AuthField, RoleSwitch, TractorIcon, PasswordChecklist } from '../components/AuthScreen'
import { checkName, checkEmail, checkPhone, checkShopName, checkNewPassword, checkConfirm } from '../lib/validate'
import { supabase } from '../lib/supabase'
import { useAuth, homeFor, friendlyAuthError } from '../context/AuthContext'

// Register page. Figma: Registration Page (Consumer) 81:156 and Registration Page (Farmer) 86:412.
// /register?role=farmer shows the farmer version (with Shop Name).
// Only Buyers (consumers) and Farmers can sign up here (decision D2). Admin accounts are never
// created from this page, and farmer accounts wait for admin approval.
const EMPTY = { name: '', email: '', phone: '', shop: '', password: '', confirm: '' }

export default function Register() {
  const [searchParams, setSearchParams] = useSearchParams()
  const role = searchParams.get('role') === 'farmer' ? 'farmer' : 'consumer'
  const isFarmer = role === 'farmer'

  const { session, profile, loading } = useAuth()
  const navigate = useNavigate()

  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  // Already logged in? No need to register again.
  if (!busy && !loading && session && profile) {
    return <Navigate to={homeFor(profile)} replace />
  }

  // Typing in a box clears that box's old error message
  function update(field) {
    return (event) => {
      setForm({ ...form, [field]: event.target.value })
      if (errors[field]) setErrors({ ...errors, [field]: '' })
    }
  }

  function changeRole(next) {
    setSearchParams(new URLSearchParams({ role: next }))
    setErrors({})
    setNotice(null)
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
    if (Object.values(found).some(Boolean)) return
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
        emailRedirectTo: `${window.location.origin}/login?role=${role}`,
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
      setNotice({ type: 'error', text: 'An account with this email already exists. Please log in instead.' })
      return
    }

    // Email confirmation OFF: Supabase logs the new user in straight away
    if (data.session) {
      navigate(isFarmer ? '/farmer' : '/products', { replace: true })
      return
    }

    // Email confirmation ON (Supabase default): they must click the link in their email first
    setForm(EMPTY)
    setNotice({
      type: 'ok',
      text: isFarmer
        ? `Almost done! We sent a confirmation link to ${form.email.trim()}. After you confirm, an eFarm admin will review your farmer account before you can sell.`
        : `Almost done! We sent a confirmation link to ${form.email.trim()}. Open it to activate your account, then log in. (Check Spam too.)`,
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
        <div className="auth-form__head">
          <h2>
            {isFarmer ? 'Create a Farmer Account' : 'Create a Consumer Account'}
            <img src="/images/auth/icon-sprout.png" alt="" className="auth-sprout" />
          </h2>
          <p>Join our community and start your journey today.</p>
          {isFarmer && <TractorIcon />}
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

        <RoleSwitch role={role} onChange={changeRole} />

        <div className="auth-form__buttons">
          {isFarmer ? (
            <>
              <button type="submit" className="auth-btn" disabled={busy}>{busy ? 'Creating…' : 'Create'}</button>
              <Link to="/" className="auth-btn">Back to Home</Link>
            </>
          ) : (
            <button type="submit" className="auth-btn auth-btn--wide" disabled={busy}>
              {busy ? 'Creating account…' : 'Create Consumer Account'}
            </button>
          )}
        </div>

        {notice && (
          <p className={notice.type === 'error' ? 'auth-notice auth-notice--error' : 'auth-notice'} role="alert">
            {notice.text}
          </p>
        )}

        {/* Figma: "Already have a account?" */}
        <p className="auth-switch">
          Already have an account? <Link to={`/login?role=${role}`}>Log In</Link>
        </p>
      </form>
    </AuthScreen>
  )
}
