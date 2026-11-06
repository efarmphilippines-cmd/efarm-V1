import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { checkName, checkPhone } from '../lib/validate'
import { checkAvatar, uploadAvatar, removeAvatar } from '../lib/profiles'
import { shrinkImage, PROFILE_PHOTO } from '../lib/shrinkImage'
import { formatDate } from '../lib/orders'
import { PageHead } from '../components/admin/AdminUi'
import { FormField } from '../components/AddressFields'
import FarmerAvatar from '../components/FarmerAvatar'
import { SecuritySection } from './ConsumerAccount'
import { STATUS_LABEL } from './Account'
import PolicyEditor from '../components/admin/PolicyEditor'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import '../components/FarmerPages.css'

// The admin's OWN profile — /admin/profile (name, contact number, address, photo).
// Only these fields are sent, so role and permissions can never change here
// (the database's protect_profile_fields trigger refuses that anyway). One profile row, updated in place.
export default function AdminProfile() {
  const { profile, refreshProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState(null)
  const [form, setForm] = useState({})
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [preparing, setPreparing] = useState(false)

  useEffect(() => {
    if (!photoFile) return
    const url = URL.createObjectURL(photoFile)
    setPhotoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  function start() {
    setForm({ full_name: profile.full_name ?? '', contact_number: profile.contact_number ?? '', address: profile.address ?? '' })
    setErrors({})
    setNotice(null)
    setPhotoFile(null)
    setPhotoPreview('')
    setEditing(true)
  }

  async function pickPhoto(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setPreparing(true)
    setErrors((e) => ({ ...e, photo: '' }))
    try {
      setPhotoFile(await shrinkImage(file, PROFILE_PHOTO))
    } catch (error) {
      setErrors((e) => ({ ...e, photo: error.message }))
    }
    setPreparing(false)
  }

  async function save(event) {
    event.preventDefault()
    const phone = form.contact_number.replace(/[\s-]/g, '')
    const found = {
      full_name: checkName(form.full_name),
      contact_number: phone ? checkPhone(phone) : '',
      address: form.address.trim().length > 200 ? 'Keep the address to 200 characters.' : '',
      photo: photoFile ? checkAvatar(photoFile) : errors.photo,
    }
    Object.keys(found).forEach((k) => !found[k] && delete found[k])
    setErrors(found)
    if (Object.keys(found).length) {
      document.getElementById(`adp-${Object.keys(found)[0]}`)?.focus()
      return
    }
    const changes = { full_name: form.full_name.trim(), contact_number: phone || null, address: form.address.trim() || null }
    setBusy(true)
    try {
      if (photoFile) changes.avatar_url = await uploadAvatar(profile.user_id, photoFile)
      const { data, error } = await supabase.from('profiles').update(changes).eq('user_id', profile.user_id).select('user_id')
      if (error || !data?.length) {
        if (changes.avatar_url) await removeAvatar(changes.avatar_url)
        throw error ?? new Error('The database did not allow this change.')
      }
      if (changes.avatar_url && profile.avatar_url) await removeAvatar(profile.avatar_url)
    } catch (error) {
      setBusy(false)
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
      return
    }
    await refreshProfile()
    setBusy(false)
    setEditing(false)
    setNotice({ type: 'ok', text: 'Your profile was saved.' })
  }

  const set = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }))
    if (errors[field]) setErrors((x) => ({ ...x, [field]: '' }))
  }

  return (
    <div className="admin-page">
      <PageHead title="My Profile" subtitle="Your administrator account details." />
      <div className="cf-page adm-cf">
        <section className="cf-card fpf-hero adm-hero" aria-label="Profile overview">
          <FarmerAvatar farmer={profile} className="fpf-hero__photo" />
          <div className="fpf-hero__text">
            <h2>{profile.full_name}</h2>
            <p className="fpf-hero__farm">Administrator</p>
            <ul className="fpf-hero__facts">
              <li>{profile.email}</li>
              <li><span className="st st--completed">{STATUS_LABEL[profile.account_status] ?? profile.account_status}</span></li>
            </ul>
          </div>
          {!editing && (
            <div className="fpf-hero__actions">
              <button type="button" className="cf-btn cf-btn--primary" onClick={start}>Edit Profile</button>
            </div>
          )}
        </section>

        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}

        {editing ? (
          <form className="cf-card acc__card" onSubmit={save} noValidate aria-label="Edit profile">
            <div className="acc__head"><div><h2>Edit profile</h2><p>Your role and permissions are not changed here.</p></div></div>
            <div className="fpf-photo">
              {photoPreview ? <img src={photoPreview} alt="New profile photo preview" className="fpf-photo__img" /> : <FarmerAvatar farmer={profile} className="fpf-photo__img" />}
              <div>
                <label className="cf-btn cf-btn--ghost fpf-photo__btn">
                  {preparing ? 'Preparing photo…' : profile.avatar_url || photoPreview ? 'Change photo' : 'Add photo'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickPhoto} disabled={preparing} />
                </label>
                <p className="cf-hint">Optional. JPG, PNG or WEBP.</p>
                {errors.photo && <p className="cf-error">{errors.photo}</p>}
              </div>
            </div>
            <div className="cf-grid">
              <FormField id="adp-full_name" label="Full Name" value={form.full_name} onChange={set('full_name')} autoComplete="name" error={errors.full_name} />
              <FormField id="adp-contact_number" label="Contact Number" optional value={form.contact_number} onChange={set('contact_number')} type="tel" inputMode="tel"
                placeholder="09171234567" autoComplete="tel" error={errors.contact_number} />
              <FormField id="adp-email" label="Email Address" value={profile.email} readOnly hint="Your sign-in email. It can’t be changed here." />
              <FormField id="adp-address" label="Address" optional value={form.address} onChange={set('address')} placeholder="Office or town" error={errors.address} />
            </div>
            <div className="cf-actions acc__actions">
              <button type="button" className="cf-btn cf-btn--ghost" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
              <button type="submit" className="cf-btn cf-btn--primary" disabled={busy || preparing}>{busy ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        ) : (
          <section className="cf-card acc__card" aria-labelledby="adp-info">
            <div className="acc__head"><div><h2 id="adp-info">Personal information</h2></div></div>
            <dl className="acc-facts">
              <div><dt>Full name</dt><dd>{profile.full_name}</dd></div>
              <div><dt>Email</dt><dd>{profile.email}</dd></div>
              <div><dt>Contact number</dt><dd>{profile.contact_number || <span className="acc-missing">Not added yet</span>}</dd></div>
              <div><dt>Address</dt><dd>{profile.address || <span className="acc-missing">Not added yet</span>}</dd></div>
              <div><dt>Role</dt><dd>Administrator</dd></div>
            </dl>
          </section>
        )}
      </div>
    </div>
  )
}

// /admin/settings — sign-in details and password (same secure check as consumers and farmers)
export function AdminSettings() {
  const { profile } = useAuth()
  return (
    <div className="admin-page">
      <PageHead title="Account Settings" subtitle="Your sign-in details and password, and the Cancellation Policy." />
      <div className="cf-page adm-cf">
        <section className="cf-card acc__card" aria-labelledby="ads-account">
          <div className="acc__head"><div><h2 id="ads-account">Account</h2></div></div>
          <dl className="acc-facts">
            <div><dt>Sign-in email</dt><dd>{profile.email}</dd></div>
            <div><dt>Account type</dt><dd>Administrator</dd></div>
            <div><dt>Status</dt><dd><span className="st st--completed">{STATUS_LABEL[profile.account_status] ?? profile.account_status}</span></dd></div>
            {profile.created_at && <div><dt>Member since</dt><dd>{formatDate(profile.created_at.slice(0, 10))}</dd></div>}
          </dl>
          <p className="cf-hint">Changing your password does not change your admin access.</p>
        </section>
        <SecuritySection profile={profile} />
        <PolicyEditor />
      </div>
    </div>
  )
}
