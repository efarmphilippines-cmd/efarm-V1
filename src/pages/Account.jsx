import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { checkAvatar, uploadAvatar, removeAvatar } from '../lib/profiles'
import FarmerAvatar from '../components/FarmerAvatar'
import { shrinkImage, PROFILE_PHOTO } from '../lib/shrinkImage'
import { useAuth } from '../context/AuthContext'
import { checkName, checkPhone } from '../lib/validate'
import { Link, Navigate } from 'react-router'
import AddressFields from '../components/AddressFields'
import { addressFromProfile, addressToColumns, checkAddress, legacyAddress, EMPTY_ADDRESS, sameAddress } from '../lib/address'
import ConsumerAccount from './ConsumerAccount'
import FarmerAccount from './FarmerAccount'
import './Dashboard.css'
import './FarmerProducts.css'

// My Account (every logged-in user). Users can edit their own details.
// Role, approval status and email are shown but can NOT be changed here;
// the database also refuses those changes (protect_profile_fields trigger).
export const ROLE_LABEL = { buyer: 'Buyer (Consumer)', farmer: 'Farmer', admin: 'Admin' }
export const STATUS_LABEL = { active: 'Active', pending: 'Waiting for approval', rejected: 'Not approved', suspended: 'Deactivated', deleted: 'Deleted' }

// Consumers get ConsumerAccount.jsx, farmers get FarmerAccount.jsx (My Profile); admins keep this form.
export default function Account() {
  const { profile } = useAuth()
  if (profile.user_role === 'buyer') return <ConsumerAccount />
  if (profile.user_role === 'farmer') return <FarmerAccount />
  // Admins manage their profile inside the admin panel (v23)
  if (profile.user_role === 'admin') return <Navigate to="/admin/profile" replace />
  return <StaffAccount />
}

function StaffAccount() {
  const { profile, refreshProfile } = useAuth()
  const isFarmer = profile.user_role === 'farmer'
  const isBuyer = profile.user_role === 'buyer'
  // Consumers: delivery address in parts (used to fill in Delivery and Payment)
  const [addressParts, setAddressParts] = useState(addressFromProfile(profile))
  const oldLine = legacyAddress(profile)
  const [form, setForm] = useState({
    full_name: profile.full_name ?? '',
    contact_number: profile.contact_number ?? '',
    address: profile.address ?? '',
    farm_name: profile.farm_name ?? '',
    farm_location: profile.farm_location ?? '',
    bio: profile.bio ?? '',
    years_farming: profile.years_farming != null ? String(profile.years_farming) : '',
  })
  const [photoFile, setPhotoFile] = useState(null)
  const [preparing, setPreparing] = useState(false) // true while the photo is being made smaller
  const [photoPreview, setPhotoPreview] = useState('')

  useEffect(() => {
    if (!photoFile) return
    const url = URL.createObjectURL(photoFile)
    setPhotoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  // The chosen photo is made smaller on the device first (see lib/shrinkImage.js)
  async function pickPhoto(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setPreparing(true)
    setErrors((current) => ({ ...current, photo: '' }))
    try {
      setPhotoFile(await shrinkImage(file, PROFILE_PHOTO))
    } catch (error) {
      setErrors((current) => ({ ...current, photo: error.message }))
    }
    setPreparing(false)
  }

  function update(field) {
    return (event) => setForm({ ...form, [field]: event.target.value })
  }

  async function handleSave(event) {
    event.preventDefault()
    const phone = form.contact_number.replace(/[\s-]/g, '')
    const found = { full_name: checkName(form.full_name), contact_number: phone ? checkPhone(phone) : '' }
    if (isFarmer && form.years_farming !== '' && !(/^\d+$/.test(form.years_farming) && Number(form.years_farming) <= 80)) {
      found.years_farming = 'Enter a whole number from 0 to 80.'
    }
    // Consumers: the address boxes are checked when any of them is filled in (all empty = no address yet)
    if (isBuyer && !sameAddress(addressParts, EMPTY_ADDRESS)) Object.assign(found, checkAddress(addressParts))
    if (photoFile) found.photo = checkAvatar(photoFile)
    // Keep showing a message about a refused photo (the other details can still be saved)
    setErrors({ ...found, photo: found.photo || errors.photo })
    setNotice(null)
    if (Object.values(found).some(Boolean)) return

    const changes = {
      full_name: form.full_name.trim(),
      contact_number: phone || null,
    }
    if (isBuyer) {
      // Only touch the address when the consumer actually filled in the boxes (an older one-line address is kept otherwise)
      if (!sameAddress(addressParts, EMPTY_ADDRESS) || !oldLine) Object.assign(changes, addressToColumns(addressParts))
      if (sameAddress(addressParts, EMPTY_ADDRESS) && oldLine) delete changes.address
    } else {
      changes.address = form.address.trim() || null
    }
    if (isFarmer) {
      changes.farm_name = form.farm_name.trim() || null
      changes.farm_location = form.farm_location.trim() || null
      changes.bio = form.bio.trim() || null
      changes.years_farming = form.years_farming === '' ? null : Number(form.years_farming)
    }

    setBusy(true)
    try {
      // New photo: upload first, save the address, then remove the old photo
      if (photoFile) changes.avatar_url = await uploadAvatar(profile.user_id, photoFile)
      const { error } = await supabase.from('profiles').update(changes).eq('user_id', profile.user_id)
      if (error) {
        if (changes.avatar_url) await removeAvatar(changes.avatar_url)
        throw error
      }
      if (changes.avatar_url && profile.avatar_url) await removeAvatar(profile.avatar_url)
    } catch (error) {
      setBusy(false)
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
      return
    }
    setBusy(false)
    setPhotoFile(null)
    await refreshProfile()
    setNotice({ type: 'ok', text: 'Your details were saved.' })
  }

  return (
    <section className="dash container">
      <h1 className="dash__title">My Account</h1>
      {isBuyer && (!profile.contact_number || !profile.address_barangay) && (
        <p className="cf-note">Add your contact number and delivery address to make checkout faster. <Link to="/account/setup?next=/account">Complete your profile</Link></p>
      )}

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
        {isBuyer ? (
          <fieldset className="account-address">
            <legend>Delivery address</legend>
            <p className="dash-help">Filled in automatically on Delivery and Payment. You can still change it for a single order there.</p>
            {oldLine && <p className="cf-note">Previously saved address: <strong>{oldLine}</strong>. Enter it in the boxes below to use it at checkout.</p>}
            <AddressFields idPrefix="acc-addr" value={addressParts} onChange={setAddressParts} errors={errors} />
          </fieldset>
        ) : (
          <Field id="acc-address" label="Address" value={form.address} onChange={update('address')}
            placeholder="Sitio, Barangay, Town" autoComplete="street-address" />
        )}
        {isFarmer && (
          <>
            <div className="dash-field">
              <span className="product-form__label">Profile photo (shown on the Home and Farmers pages)</span>
              <div className="account-photo">
                {photoPreview ? (
                  <img src={photoPreview} alt="New profile photo preview" className="account-photo__img" />
                ) : (
                  <FarmerAvatar farmer={profile} className="account-photo__img" />
                )}
                <label className="btn btn--white btn--small product-form__file">
                  {preparing ? 'Preparing photo…' : profile.avatar_url || photoPreview ? 'Change photo' : 'Add photo'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickPhoto} disabled={preparing} />
                </label>
              </div>
              <p className="dash-help">A clear photo of your face, JPG/PNG/WEBP. Any phone photo works: it is made smaller automatically.</p>
              {errors.photo && <p className="dash-field__error">{errors.photo}</p>}
            </div>
            <Field id="acc-years" label="Years of farming" value={form.years_farming} onChange={update('years_farming')}
              error={errors.years_farming} inputMode="numeric" placeholder="e.g. 25" />
            <Field id="acc-farm" label="Shop or farm name" value={form.farm_name} onChange={update('farm_name')} />
            <Field id="acc-location" label="Farm location" value={form.farm_location} onChange={update('farm_location')} placeholder="Sitio Gardunio, Brgy. Binday" />
            <div className="dash-field">
              <label htmlFor="acc-bio">About your farm</label>
              <textarea id="acc-bio" rows="3" value={form.bio} onChange={update('bio')} maxLength={400} />
            </div>
          </>
        )}
        <div className="dash-form__actions">
          <button type="submit" className="btn btn--green" disabled={busy || preparing}>{busy ? 'Saving…' : 'Save changes'}</button>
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
