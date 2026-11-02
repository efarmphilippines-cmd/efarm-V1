import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { checkName, checkPhone } from '../lib/validate'
import { addressFromProfile, addressToColumns, checkAddress, legacyAddress } from '../lib/address'
import { skipProfileSetup } from '../lib/profileSetup'
import AddressFields, { FormField } from '../components/AddressFields'
import '../components/ConsumerForms.css'
import './ProfileSetup.css'

// Profile Setup (consumers): shown after registering, and when signing in with an incomplete profile.
// Saves name, contact number and the delivery address (in parts) to the consumer's OWN profile row.
// The email comes from the login account and cannot be changed here (the database blocks it too).
export default function ProfileSetup() {
  const { profile, refreshProfile } = useAuth()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const nextParam = searchParams.get('next') || ''
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/products'

  const [name, setName] = useState(profile.full_name ?? '')
  const [phone, setPhone] = useState(profile.contact_number ?? '')
  const [address, setAddress] = useState(addressFromProfile(profile))
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const oldLine = legacyAddress(profile)
  const firstName = (profile.full_name || '').trim().split(/\s+/)[0]

  async function handleSave(event) {
    event.preventDefault()
    const found = { name: checkName(name), phone: checkPhone(phone), ...checkAddress(address) }
    Object.keys(found).forEach((k) => !found[k] && delete found[k])
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length > 0) {
      const first = Object.keys(found)[0]
      document.getElementById(first === 'name' || first === 'phone' ? `setup-${first}` : `setup-addr-${first}`)?.focus()
      return
    }
    setBusy(true)
    const changes = { full_name: name.trim(), contact_number: phone.replace(/[\s-]/g, ''), ...addressToColumns(address) }
    const { error } = await supabase.from('profiles').update(changes).eq('user_id', profile.user_id)
    if (error) {
      setBusy(false)
      setNotice({ type: 'error', text: `Your profile could not be saved: ${error.message}` })
      return
    }
    await refreshProfile()
    navigate(next, { replace: true, state: { profileSaved: true } })
  }

  function skip() {
    skipProfileSetup(profile.user_id)
    navigate(next, { replace: true })
  }

  return (
    <div className="cf-page">
      <div className="page-wrap setup">
        <header className="cf-page__head setup__head">
          <p className="cf-kicker">Welcome{firstName ? `, ${firstName}` : ''}!</p>
          <h1>Complete your profile</h1>
          <p>Add your contact number and delivery address once, and we’ll fill them in for you every time you check out.</p>
        </header>

        <div className="setup__grid">
          <form className="setup__form" onSubmit={handleSave} noValidate>
            <section className="cf-card" aria-labelledby="setup-personal">
              <div className="cf-card__head">
                <span className="cf-card__num" aria-hidden="true">1</span>
                <div>
                  <h2 id="setup-personal">Personal Information</h2>
                  <p>So farmers know who the order is for and how to reach you.</p>
                </div>
              </div>
              <div className="cf-grid">
                <FormField id="setup-name" label="Full Name" value={name} autoComplete="name" error={errors.name}
                  onChange={(e) => setName(e.target.value)} />
                <FormField id="setup-phone" label="Contact Number" value={phone} type="tel" autoComplete="tel" inputMode="tel"
                  placeholder="09171234567" error={errors.phone} onChange={(e) => setPhone(e.target.value)} />
                <div className="cf-field--wide">
                  <FormField id="setup-email" label="Email Address" value={profile.email} readOnly
                    hint="This is the email you signed up with. It can’t be changed here." />
                </div>
              </div>
            </section>

            <section className="cf-card" aria-labelledby="setup-address">
              <div className="cf-card__head">
                <span className="cf-card__num" aria-hidden="true">2</span>
                <div>
                  <h2 id="setup-address">Delivery Address</h2>
                  <p>Used for Door-to-Door Delivery. Fields marked * are required.</p>
                </div>
              </div>
              {oldLine && (
                <p className="cf-note">
                  Your previously saved address: <strong>{oldLine}</strong>. Please enter it in the boxes below. It stays as it is until you save.
                </p>
              )}
              <AddressFields idPrefix="setup-addr" value={address} onChange={setAddress} errors={errors} />
            </section>

            {notice && <p className={`cf-note cf-note--${notice.type}`} role="alert">{notice.text}</p>}

            <div className="cf-actions setup__actions">
              <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save Profile'}</button>
              <button type="button" className="cf-btn cf-btn--ghost" onClick={skip} disabled={busy}>Skip for now</button>
            </div>
            <p className="cf-hint">
              If you skip, you can finish this anytime in <Link to="/account">My Account</Link>. You’ll need a contact number and
              address before choosing Door-to-Door Delivery.
            </p>
          </form>

          <aside className="setup__aside" aria-label="Why complete your profile">
            <ul>
              <li>
                <span className="setup__icon" aria-hidden="true"><Icon d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" /></span>
                <div><strong>Faster checkout</strong><p>Your details are filled in automatically on Delivery and Payment.</p></div>
              </li>
              <li>
                <span className="setup__icon" aria-hidden="true"><Icon d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5zM15 5l4 4" /></span>
                <div><strong>Change it per order</strong><p>You can still use a different contact or address for one order without changing your profile.</p></div>
              </li>
              <li>
                <span className="setup__icon" aria-hidden="true"><Icon d="M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 11V7a5 5 0 0 1 10 0v4" /></span>
                <div><strong>Shared only when you order</strong><p>Only the farmers you order from can see your contact and address.</p></div>
              </li>
            </ul>
          </aside>
        </div>
      </div>
    </div>
  )
}

// Small line icons (Lucide, ISC licence)
function Icon({ d }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}
