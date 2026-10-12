import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import AuthScreen, { AuthField, RoleSwitch, TractorIcon } from '../components/AuthScreen'
import { checkName, checkEmail, checkPhone, checkShopName, checkNewPassword, checkConfirm } from '../lib/validate'

// Register page. Figma: Registration Page (Consumer) 81:156 and Registration Page (Farmer) 86:412.
// /register?role=farmer shows the farmer version (with Shop Name).
// Only Buyers (consumers) and Farmers can sign up here (decision D2). Admin accounts are never
// created from this page, and farmer accounts wait for admin approval.
const EMPTY = { name: '', email: '', phone: '', shop: '', password: '', confirm: '' }

export default function Register() {
  const [searchParams, setSearchParams] = useSearchParams()
  const role = searchParams.get('role') === 'farmer' ? 'farmer' : 'consumer'
  const isFarmer = role === 'farmer'

  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')

  function update(field) {
    return (event) => setForm({ ...form, [field]: event.target.value })
  }

  function changeRole(next) {
    setSearchParams(new URLSearchParams({ role: next }))
    setErrors({})
    setNotice('')
  }

  function handleSubmit(event) {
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
    if (Object.values(found).some(Boolean)) {
      setNotice('')
      return
    }
    // Phase 5 replaces this with a real Supabase sign-up. Supabase Auth keeps the password
    // safely hashed; our own tables never store it.
    setNotice(
      isFarmer
        ? 'Your details look complete. After accounts are connected in the next phase, farmer accounts will wait for admin approval before you can sell.'
        : 'Your details look complete. Creating accounts will work once they are connected to the database in the next phase.',
    )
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
        <AuthField id="reg-confirm" label="Confirm Password" icon="/images/auth/icon-confirm.png" type="password" autoComplete="new-password"
          placeholder="Confirm your password" value={form.confirm} onChange={update('confirm')} error={errors.confirm} />

        <RoleSwitch role={role} onChange={changeRole} />

        <div className="auth-form__buttons">
          {isFarmer ? (
            <>
              <button type="submit" className="auth-btn">Create</button>
              <Link to="/" className="auth-btn">Back to Home</Link>
            </>
          ) : (
            <button type="submit" className="auth-btn auth-btn--wide">Create Consumer Account</button>
          )}
        </div>

        {notice && <p className="auth-notice" role="status">{notice}</p>}

        {/* Figma: "Already have a account?" */}
        <p className="auth-switch">
          Already have an account? <Link to={`/login?role=${role}`}>Log In</Link>
        </p>
      </form>
    </AuthScreen>
  )
}
