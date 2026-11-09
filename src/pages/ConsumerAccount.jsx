import { useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth, friendlyAuthError } from '../context/AuthContext'
import { checkName, checkPhone, checkNewPassword, checkConfirm } from '../lib/validate'
import { addressFromProfile, addressToColumns, checkAddress, composeAddress, legacyAddress, sameAddress, EMPTY_ADDRESS } from '../lib/address'
import { mapLink } from '../lib/mapbox'
import AddressFields, { FormField } from '../components/AddressFields'
import LocationCheck from '../components/LocationCheck'
import { PasswordChecklist } from '../components/AuthScreen'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'

// My Account for CONSUMERS: Personal Information, Delivery Address (with the Mapbox pin) and
// Security and Password. Everything is saved to the consumer's OWN profile row / Supabase Auth.
// Orders keep the contact details and address they were placed with, so editing here never changes them.
export default function ConsumerAccount() {
  const { profile } = useAuth()
  return (
    <div className="cf-page">
      <div className="cf-shell acc">
        <header className="cf-page__head">
          <h1>My Account</h1>
          <p>Your details are filled in automatically when you check out. You can still change them for a single order there.</p>
        </header>
        <nav className="acc__jump" aria-label="Account sections">
          <a href="#personal">Personal information</a>
          <a href="#address">Delivery address</a>
          <a href="#security">Security and password</a>
          <Link to="/orders">My orders</Link>
        </nav>
        <PersonalSection profile={profile} />
        <AddressSection profile={profile} />
        <SecuritySection profile={profile} />
        <p className="acc__privacy">How we use and protect your information: <Link to="/privacy">Privacy Policy</Link></p>
      </div>
    </div>
  )
}

function SectionHead({ id, title, text, action }) {
  return (
    <div className="acc__head">
      <div>
        <h2 id={id}>{title}</h2>
        {text && <p>{text}</p>}
      </div>
      {action}
    </div>
  )
}

// ---------- A. Personal information ----------
function PersonalSection({ profile }) {
  const { refreshProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(profile.full_name ?? '')
  const [phone, setPhone] = useState(profile.contact_number ?? '')
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  function start() {
    setName(profile.full_name ?? '')
    setPhone(profile.contact_number ?? '')
    setErrors({})
    setNotice(null)
    setEditing(true)
  }

  async function save(event) {
    event.preventDefault()
    const found = { name: checkName(name), phone: checkPhone(phone) }
    Object.keys(found).forEach((k) => !found[k] && delete found[k])
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    const { error } = await supabase.from('profiles').update({ full_name: name.trim(), contact_number: phone.replace(/[\s-]/g, '') }).eq('user_id', profile.user_id)
    setBusy(false)
    if (error) {
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
      return
    }
    await refreshProfile()
    setEditing(false)
    setNotice({ type: 'ok', text: 'Your personal information was saved.' })
  }

  return (
    <section className="cf-card acc__card" id="personal" aria-labelledby="acc-personal">
      <SectionHead id="acc-personal" title="Personal information" text="Used for your orders and so farmers can reach you."
        action={!editing && <button type="button" className="cf-btn cf-btn--ghost acc__edit" onClick={start}>Edit Profile</button>} />
      {notice && !editing && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      {editing ? (
        <form onSubmit={save} noValidate>
          <div className="cf-grid">
            <FormField id="acc-name" label="Full Name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={errors.name} />
            <FormField id="acc-phone" label="Contact Number" value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel"
              autoComplete="tel" placeholder="09171234567" error={errors.phone} />
            <div className="cf-field--wide">
              <FormField id="acc-email" label="Email Address" value={profile.email} readOnly hint="Your sign-in email. It can’t be changed here." />
            </div>
          </div>
          {notice?.type === 'error' && <p className="cf-note cf-note--error" role="alert">{notice.text}</p>}
          <div className="cf-actions acc__actions">
            <button type="button" className="cf-btn cf-btn--ghost" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
          </div>
        </form>
      ) : (
        <dl className="acc-facts">
          <div><dt>Full name</dt><dd>{profile.full_name}</dd></div>
          <div><dt>Email</dt><dd>{profile.email}</dd></div>
          <div><dt>Contact number</dt><dd>{profile.contact_number || <span className="acc-missing">Not added yet</span>}</dd></div>
          <div><dt>Account type</dt><dd>Consumer</dd></div>
        </dl>
      )}
    </section>
  )
}

// ---------- B. Delivery address (+ map pin) ----------
function AddressSection({ profile }) {
  const { refreshProfile } = useAuth()
  const saved = addressFromProfile(profile)
  const savedPin = profile.address_lat != null ? { lat: Number(profile.address_lat), lng: Number(profile.address_lng) } : null
  const [editing, setEditing] = useState(false)
  const [address, setAddress] = useState(saved)
  const [pin, setPin] = useState(null)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const oldLine = legacyAddress(profile)
  const hasAddress = !sameAddress(saved, EMPTY_ADDRESS)

  function start() {
    setAddress(addressFromProfile(profile))
    setPin(null)
    setErrors({})
    setNotice(null)
    setEditing(true)
  }

  async function save(event) {
    event.preventDefault()
    const found = checkAddress(address)
    setErrors(found)
    if (Object.keys(found).length) {
      document.getElementById(`acc-addr-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setBusy(true)
    // A newly confirmed pin is saved with the address. Same address and no new pin: the saved pin stays.
    // Changed address without a confirmed pin: no pin (never a guessed one; the database also enforces this).
    const changes = { ...addressToColumns(address) }
    if (pin) Object.assign(changes, { address_lat: Number(pin.lat.toFixed(6)), address_lng: Number(pin.lng.toFixed(6)) })
    else if (!sameAddress(address, saved)) Object.assign(changes, { address_lat: null, address_lng: null })
    const { error } = await supabase.from('profiles').update(changes).eq('user_id', profile.user_id)
    setBusy(false)
    if (error) {
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
      return
    }
    await refreshProfile()
    setEditing(false)
    setNotice({ type: 'ok', text: pin ? 'Your delivery address and map pin were saved.' : sameAddress(address, saved) && savedPin ? 'Your delivery address was saved.' : 'Your delivery address was saved (without a map pin).' })
  }

  return (
    <section className="cf-card acc__card" id="address" aria-labelledby="acc-address">
      <SectionHead id="acc-address" title="Delivery address" text="Used for Door-to-Door Delivery. Your past orders keep the address they were placed with."
        action={!editing && <button type="button" className="cf-btn cf-btn--ghost acc__edit" onClick={start}>{hasAddress ? 'Edit Address' : 'Add Address'}</button>} />
      {notice && !editing && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      {editing ? (
        <form onSubmit={save} noValidate>
          {oldLine && <p className="cf-note">Previously saved address: <strong>{oldLine}</strong>. Please enter it in the boxes below.</p>}
          <AddressFields idPrefix="acc-addr" value={address} onChange={(next) => { setAddress(next); setErrors({}) }} errors={errors} />
          <LocationCheck parts={address} pin={pin} onPin={setPin}
            savedPin={sameAddress(address, saved) ? savedPin : null}
            confirmedText="Location confirmed. It will be saved with your address." />
          {notice?.type === 'error' && <p className="cf-note cf-note--error" role="alert">{notice.text}</p>}
          <div className="cf-actions acc__actions">
            <button type="button" className="cf-btn cf-btn--ghost" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
          </div>
        </form>
      ) : hasAddress ? (
        <dl className="acc-facts">
          <div><dt>Address</dt><dd>{composeAddress(saved)}</dd></div>
          <div>
            <dt>Map pin</dt>
            <dd>
              {savedPin ? (
                <>Confirmed · <a href={mapLink(savedPin.lat, savedPin.lng)} target="_blank" rel="noreferrer">Open in Google Maps ↗</a></>
              ) : (
                <span className="acc-missing">No map pin saved</span>
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="acc-missing">{oldLine ? `Previously saved: ${oldLine}. Press “Add Address” to enter it in parts.` : 'No delivery address saved yet.'}</p>
      )}
    </section>
  )
}

// ---------- C. Security and password ----------
// 1. The current password is checked by Supabase Auth (signing in again with it).
// 2. Then Supabase Auth changes the password. eFarm's own tables never see or store it.
export function SecuritySection({ profile }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [shown, setShown] = useState({})
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  async function save(event) {
    event.preventDefault()
    const found = {
      current: current ? '' : 'Please enter your current password.',
      next: checkNewPassword(next) || (next && next === current ? 'Choose a password different from your current one.' : ''),
      confirm: checkConfirm(next, confirm),
    }
    Object.keys(found).forEach((k) => !found[k] && delete found[k])
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length) {
      document.getElementById(`pw-${Object.keys(found)[0] === 'next' ? 'new' : Object.keys(found)[0]}`)?.focus()
      return
    }
    setBusy(true)
    const check = await supabase.auth.signInWithPassword({ email: profile.email, password: current })
    if (check.error) {
      setBusy(false)
      const wrong = (check.error.message || '').toLowerCase().includes('invalid login credentials')
      setErrors({ current: wrong ? 'Your current password is not correct.' : friendlyAuthError(check.error) })
      return
    }
    const { error } = await supabase.auth.updateUser({ password: next })
    setBusy(false)
    if (error) {
      setNotice({ type: 'error', text: friendlyAuthError(error) })
      return
    }
    setCurrent('')
    setNext('')
    setConfirm('')
    setShown({})
    setNotice({ type: 'ok', text: 'Your password was changed. Use the new password the next time you sign in.' })
  }

  const field = (id, key, label, value, setValue, autoComplete) => (
    <div className="cf-field">
      <label htmlFor={id}>{label} <span className="cf-req" aria-hidden="true">*</span></label>
      <div className="acc-pw">
        <input id={id} type={shown[key] ? 'text' : 'password'} value={value} autoComplete={autoComplete}
          onChange={(e) => { setValue(e.target.value); if (errors[key]) setErrors({ ...errors, [key]: '' }) }}
          aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `${id}-error` : undefined} />
        <button type="button" className="acc-pw__eye" onClick={() => setShown({ ...shown, [key]: !shown[key] })}
          aria-label={shown[key] ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={Boolean(shown[key])}>
          {shown[key] ? 'Hide' : 'Show'}
        </button>
      </div>
      {errors[key] && <p className="cf-error" id={`${id}-error`}>{errors[key]}</p>}
    </div>
  )

  return (
    <section className="cf-card acc__card" id="security" aria-labelledby="acc-security">
      <SectionHead id="acc-security" title="Security and password" text="To change your password, first confirm your current one." />
      <form onSubmit={save} noValidate className="acc-security">
        <input type="email" autoComplete="username" value={profile.email} readOnly hidden />
        <div className="cf-grid acc-security__grid">
          <div className="cf-field--wide">{field('pw-current', 'current', 'Current Password', current, setCurrent, 'current-password')}</div>
          {field('pw-new', 'next', 'New Password', next, setNext, 'new-password')}
          {field('pw-confirm', 'confirm', 'Confirm New Password', confirm, setConfirm, 'new-password')}
        </div>
        <PasswordChecklist id="pw-rules" password={next} confirm={confirm} />
        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
        <div className="cf-actions acc__actions">
          <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Updating…' : 'Update Password'}</button>
        </div>
      </form>
    </section>
  )
}
