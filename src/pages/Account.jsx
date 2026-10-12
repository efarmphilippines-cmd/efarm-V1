import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { checkName, checkPhone } from '../lib/validate'
import './Dashboard.css'

// My Account (every logged-in user). Users can edit their own details.
// Role, approval status and email are shown but can NOT be changed here;
// the database also refuses those changes (protect_profile_fields trigger).
export const ROLE_LABEL = { buyer: 'Buyer (Consumer)', farmer: 'Farmer', admin: 'Admin' }
export const STATUS_LABEL = { active: 'Active', pending: 'Waiting for approval', rejected: 'Not approved', suspended: 'Suspended' }

export default function Account() {
  const { profile, refreshProfile } = useAuth()
  const isFarmer = profile.user_role === 'farmer'
  const [form, setForm] = useState({
    full_name: profile.full_name ?? '',
    contact_number: profile.contact_number ?? '',
    address: profile.address ?? '',
    farm_name: profile.farm_name ?? '',
    farm_location: profile.farm_location ?? '',
    bio: profile.bio ?? '',
  })
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  function update(field) {
    return (event) => setForm({ ...form, [field]: event.target.value })
  }

  async function handleSave(event) {
    event.preventDefault()
    const phone = form.contact_number.replace(/[\s-]/g, '')
    const found = { full_name: checkName(form.full_name), contact_number: phone ? checkPhone(phone) : '' }
    setErrors(found)
    setNotice(null)
    if (found.full_name || found.contact_number) return

    const changes = {
      full_name: form.full_name.trim(),
      contact_number: phone || null,
      address: form.address.trim() || null,
    }
    if (isFarmer) {
      changes.farm_name = form.farm_name.trim() || null
      changes.farm_location = form.farm_location.trim() || null
      changes.bio = form.bio.trim() || null
    }

    setBusy(true)
    const { error } = await supabase.from('profiles').update(changes).eq('user_id', profile.user_id)
    setBusy(false)
    if (error) {
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
      return
    }
    await refreshProfile()
    setNotice({ type: 'ok', text: 'Your details were saved.' })
  }

  return (
    <section className="dash container">
      <h1 className="dash__title">My Account</h1>

      <dl className="dash__facts">
        <div><dt>Email</dt><dd>{profile.email}</dd></div>
        <div><dt>Account type</dt><dd>{ROLE_LABEL[profile.user_role]}</dd></div>
        <div><dt>Status</dt><dd><span className={`status status--${profile.account_status}`}>{STATUS_LABEL[profile.account_status]}</span></dd></div>
      </dl>

      <form className="dash-card dash-form" onSubmit={handleSave} noValidate>
        <h2>My details</h2>
        <Field id="acc-name" label="Full name" value={form.full_name} onChange={update('full_name')} error={errors.full_name} autoComplete="name" />
        <Field id="acc-phone" label="Contact number" value={form.contact_number} onChange={update('contact_number')} error={errors.contact_number}
          placeholder="09171234567" autoComplete="tel" type="tel" />
        <Field id="acc-address" label={isFarmer ? 'Address' : 'Delivery address'} value={form.address} onChange={update('address')}
          placeholder="Sitio, Barangay, Town" autoComplete="street-address" />
        {isFarmer && (
          <>
            <Field id="acc-farm" label="Shop or farm name" value={form.farm_name} onChange={update('farm_name')} />
            <Field id="acc-location" label="Farm location" value={form.farm_location} onChange={update('farm_location')} placeholder="Sitio Gardunio, Brgy. Binday" />
            <div className="dash-field">
              <label htmlFor="acc-bio">About your farm</label>
              <textarea id="acc-bio" rows="3" value={form.bio} onChange={update('bio')} maxLength={400} />
            </div>
          </>
        )}
        <div className="dash-form__actions">
          <button type="submit" className="btn btn--green" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
        {notice && <p className={`dash-notice dash-notice--${notice.type}`} role="alert">{notice.text}</p>}
      </form>
    </section>
  )
}

function Field({ id, label, error, ...inputProps }) {
  return (
    <div className="dash-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={Boolean(error)} {...inputProps} />
      {error && <p className="dash-field__error">{error}</p>}
    </div>
  )
}
