import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { checkName, checkPhone } from '../lib/validate'
import { checkAvatar, uploadAvatar, removeAvatar } from '../lib/profiles'
import { shrinkImage, PROFILE_PHOTO } from '../lib/shrinkImage'
import { formatDate } from '../lib/orders'
import {
  fetchMyCrops, addCrop, updateCrop, deleteCrop, checkCrop, checkAge, checkYears, farmArea, yearsLabel,
  MAX_CROPS, CROP_NAME_MAX, CROP_DESC_MAX,
} from '../lib/farmer'
import { FormField } from '../components/AddressFields'
import FarmerAvatar from '../components/FarmerAvatar'
import ConfirmDialog from '../components/ConfirmDialog'
import FarmerNav, { Icon } from '../components/FarmerNav'
import { checkQrFile, uploadQr, removeFile, signedUrl, QR_BUCKET } from '../lib/payments'
import { SecuritySection } from './ConsumerAccount'
import { ROLE_LABEL, STATUS_LABEL } from './Account'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import '../components/FarmerPages.css'

// My Profile (farmers) — /farmer/profile (also /account for farmer accounts).
// Everything is saved to the farmer's OWN profile row (no new profile is ever created) and the
// farmer's own "Crops I Grow" rows. The public profile shows only what is listed under "Public".
const BIO_MAX = 600
const CROP_SUGGESTIONS = ['Rice / Palay', 'Corn / Mais', 'Monggo (Mung beans)', 'Peanut / Mani', 'Vegetables']

export default function FarmerAccount() {
  const { profile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState(null)
  const area = farmArea(profile)

  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell fpf">
        <FarmerNav />

        <section className="cf-card fpf-hero" aria-label="Profile overview">
          <FarmerAvatar farmer={profile} className="fpf-hero__photo" />
          <div className="fpf-hero__text">
            <h1>{profile.full_name}</h1>
            <p className="fpf-hero__farm">{profile.farm_name || 'Farm name not added yet'}</p>
            <ul className="fpf-hero__facts">
              {area && <li><Icon name="pin" size={14} /> {area}</li>}
              {profile.years_farming != null && <li><Icon name="sprout" size={14} /> {yearsLabel(profile.years_farming)}</li>}
              <li><span className={`st st--${profile.account_status === 'active' ? 'completed' : 'pending'}`}>{STATUS_LABEL[profile.account_status]}</span></li>
            </ul>
          </div>
          <div className="fpf-hero__actions">
            {!editing && (
              <button type="button" className="cf-btn cf-btn--primary" onClick={() => { setEditing(true); setNotice(null) }}>Edit Profile</button>
            )}
            {profile.account_status === 'active' && (
              <Link to={`/farmers/view?id=${profile.user_id}`} className="cf-btn cf-btn--ghost">View public profile</Link>
            )}
          </div>
        </section>

        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}

        {editing ? (
          <ProfileForm profile={profile} onDone={(message) => { setEditing(false); if (message) setNotice({ type: 'ok', text: message }) }} />
        ) : (
          <ProfileView profile={profile} />
        )}

        <CropsSection />
        <GcashSection />
        <p className="acc__privacy">How we use and protect your information, including your valid ID and GCash details: <Link to="/privacy">Privacy Policy</Link></p>
      </div>
    </div>
  )
}

function Head({ id, title, text, action }) {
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

const Missing = ({ children = 'Not added yet' }) => <span className="acc-missing">{children}</span>

// ---------- View mode ----------
function ProfileView({ profile }) {
  return (
    <div className="fpf-sections">
      <section className="cf-card acc__card" id="personal" aria-labelledby="fpf-personal">
        <Head id="fpf-personal" title="Personal information" text="Your contact number and email are never shown on your public profile." />
        <dl className="acc-facts">
          <div><dt>Full name</dt><dd>{profile.full_name}</dd></div>
          <div><dt>Email</dt><dd>{profile.email}</dd></div>
          <div><dt>Contact number</dt><dd>{profile.contact_number || <Missing />}</dd></div>
          <div>
            <dt>Age</dt>
            <dd>
              {profile.age != null ? <>{profile.age} <span className="fpf-vis">{profile.show_age ? 'Shown publicly' : 'Private'}</span></> : <Missing />}
            </dd>
          </div>
          <div><dt>Farm name</dt><dd>{profile.farm_name || <Missing />}</dd></div>
        </dl>
      </section>

      <section className="cf-card acc__card" id="about" aria-labelledby="fpf-about">
        <Head id="fpf-about" title="About me" text="Shown on your public profile." />
        {profile.bio ? <p className="fpf-bio">{profile.bio}</p> : <p className="acc-missing">You have not written an introduction yet. Buyers like knowing the farmer behind their food.</p>}
        <dl className="acc-facts fpf-exp">
          <div><dt>Farming experience</dt><dd>{profile.years_farming != null ? yearsLabel(profile.years_farming) : <Missing />}</dd></div>
        </dl>
      </section>

      <section className="cf-card acc__card" id="location" aria-labelledby="fpf-location">
        <Head id="fpf-location" title="Farm location" text="Only the general area is public. Buyers who order for pickup also see the farm details." />
        <dl className="acc-facts">
          <div><dt>Barangay</dt><dd>{profile.farm_barangay || <Missing />}</dd></div>
          <div><dt>City / Municipality</dt><dd>{profile.farm_city || <Missing />}</dd></div>
          <div><dt>Province</dt><dd>{profile.farm_province || <Missing />}</dd></div>
          <div><dt>Farm details</dt><dd>{profile.farm_location || <Missing />}</dd></div>
        </dl>
      </section>
    </div>
  )
}

// ---------- Edit Profile (one form, grouped) ----------
function ProfileForm({ profile, onDone }) {
  const { refreshProfile } = useAuth()
  const [form, setForm] = useState({
    full_name: profile.full_name ?? '',
    contact_number: profile.contact_number ?? '',
    age: profile.age != null ? String(profile.age) : '',
    show_age: Boolean(profile.show_age),
    farm_name: profile.farm_name ?? '',
    bio: profile.bio ?? '',
    years_farming: profile.years_farming != null ? String(profile.years_farming) : '',
    farm_barangay: profile.farm_barangay ?? '',
    farm_city: profile.farm_city ?? '',
    farm_province: profile.farm_province ?? '',
    farm_location: profile.farm_location ?? '',
  })
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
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

  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setForm((f) => ({ ...f, [field]: value }))
    if (errors[field]) setErrors((e) => ({ ...e, [field]: '' }))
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
    const long = (v, n) => (v.trim().length > n ? `Keep this to ${n} characters.` : '')
    const found = {
      full_name: checkName(form.full_name),
      contact_number: phone ? checkPhone(phone) : '',
      age: checkAge(form.age),
      years_farming: checkYears(form.years_farming),
      bio: form.bio.trim().length > BIO_MAX ? `Keep it to ${BIO_MAX} characters.` : '',
      farm_name: long(form.farm_name, 100),
      farm_barangay: long(form.farm_barangay, 80),
      farm_city: long(form.farm_city, 80),
      farm_province: long(form.farm_province, 80),
      farm_location: long(form.farm_location, 200),
      photo: photoFile ? checkAvatar(photoFile) : errors.photo,
    }
    if (form.show_age && form.age === '') found.age = 'Enter your age, or turn off “Show my age”.'
    Object.keys(found).forEach((k) => !found[k] && delete found[k])
    setErrors(found)
    setSaveError('')
    if (Object.keys(found).length) {
      const first = Object.keys(found)[0]
      document.getElementById(`fpf-${first}`)?.focus()
      return
    }

    const changes = {
      full_name: form.full_name.trim(),
      contact_number: phone || null,
      age: form.age === '' ? null : Number(form.age),
      show_age: form.age === '' ? false : form.show_age,
      farm_name: form.farm_name.trim() || null,
      bio: form.bio.trim() || null,
      years_farming: form.years_farming === '' ? null : Number(form.years_farming),
      farm_barangay: form.farm_barangay.trim() || null,
      farm_city: form.farm_city.trim() || null,
      farm_province: form.farm_province.trim() || null,
      farm_location: form.farm_location.trim() || null,
    }
    setBusy(true)
    try {
      if (photoFile) changes.avatar_url = await uploadAvatar(profile.user_id, photoFile)
      const { error } = await supabase.from('profiles').update(changes).eq('user_id', profile.user_id)
      if (error) {
        if (changes.avatar_url) await removeAvatar(changes.avatar_url)
        throw error
      }
      if (changes.avatar_url && profile.avatar_url) await removeAvatar(profile.avatar_url)
    } catch (error) {
      setBusy(false)
      setSaveError(`Could not save: ${error.message}`)
      return
    }
    await refreshProfile()
    setBusy(false)
    onDone('Your profile was saved. Your public profile now shows the new details.')
  }

  return (
    <form className="fpf-form" onSubmit={save} noValidate aria-label="Edit profile">
      <section className="cf-card acc__card" aria-labelledby="fpf-e-personal">
        <Head id="fpf-e-personal" title="Personal information" />
        <div className="fpf-photo">
          {photoPreview ? <img src={photoPreview} alt="New profile photo preview" className="fpf-photo__img" /> : <FarmerAvatar farmer={profile} className="fpf-photo__img" />}
          <div>
            <label className="cf-btn cf-btn--ghost fpf-photo__btn">
              {preparing ? 'Preparing photo…' : profile.avatar_url || photoPreview ? 'Change photo' : 'Add photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickPhoto} disabled={preparing} />
            </label>
            <p className="cf-hint">A clear photo of yourself (JPG, PNG or WEBP). Shown on your public profile.</p>
            {errors.photo && <p className="cf-error">{errors.photo}</p>}
          </div>
        </div>
        <div className="cf-grid">
          <FormField id="fpf-full_name" label="Full Name" value={form.full_name} onChange={set('full_name')} autoComplete="name" error={errors.full_name} />
          <FormField id="fpf-contact_number" label="Contact Number" optional value={form.contact_number} onChange={set('contact_number')} type="tel" inputMode="tel"
            placeholder="09171234567" autoComplete="tel" error={errors.contact_number} hint="Private: only buyers with an order see it." />
          <FormField id="fpf-email" label="Email Address" value={profile.email} readOnly hint="Your sign-in email. It can’t be changed here." />
          <FormField id="fpf-farm_name" label="Farm Name" optional value={form.farm_name} onChange={set('farm_name')} error={errors.farm_name} placeholder="e.g. Reyes Family Farm" />
          <div className="fpf-age">
            <FormField id="fpf-age" label="Age" optional value={form.age} onChange={set('age')} inputMode="numeric" error={errors.age} placeholder="e.g. 45" />
            <label className="fpf-check">
              <input type="checkbox" checked={form.show_age} onChange={set('show_age')} id="fpf-show_age" />
              <span>Show my age on my public profile</span>
            </label>
            <p className="cf-hint">Off by default. When off, only you and eFarm admins can see it.</p>
          </div>
        </div>
      </section>

      <section className="cf-card acc__card" aria-labelledby="fpf-e-about">
        <Head id="fpf-e-about" title="About me and farming experience" text="Optional, but buyers like knowing the farmer behind their food." />
        <div className="cf-field">
          <label htmlFor="fpf-bio">About Me <span className="cf-opt">(optional)</span></label>
          <textarea id="fpf-bio" rows="5" value={form.bio} onChange={set('bio')} maxLength={BIO_MAX}
            placeholder="Tell consumers about yourself, your experience in farming, and what makes your farm special."
            aria-invalid={Boolean(errors.bio)} aria-describedby="fpf-bio-count" />
          <p className="cf-hint fpf-count" id="fpf-bio-count">{form.bio.length} / {BIO_MAX} characters</p>
          {errors.bio && <p className="cf-error">{errors.bio}</p>}
        </div>
        <div className="cf-grid">
          <FormField id="fpf-years_farming" label="Years of Farming Experience" optional value={form.years_farming} onChange={set('years_farming')}
            inputMode="numeric" placeholder="e.g. 12" error={errors.years_farming}
            hint={form.years_farming !== '' && !checkYears(form.years_farming) ? `Shown as “${yearsLabel(form.years_farming)}”.` : 'Whole number, 0 or more.'} />
        </div>
      </section>

      <section className="cf-card acc__card" aria-labelledby="fpf-e-location">
        <Head id="fpf-e-location" title="Farm location" text="Barangay, town and province are shown publicly. No exact map point is shared." />
        <div className="cf-grid">
          <FormField id="fpf-farm_barangay" label="Barangay" optional value={form.farm_barangay} onChange={set('farm_barangay')} error={errors.farm_barangay} placeholder="e.g. Binday" />
          <FormField id="fpf-farm_city" label="City / Municipality" optional value={form.farm_city} onChange={set('farm_city')} error={errors.farm_city} placeholder="e.g. San Fabian" />
          <FormField id="fpf-farm_province" label="Province" optional value={form.farm_province} onChange={set('farm_province')} error={errors.farm_province} placeholder="e.g. Pangasinan" />
          <FormField id="fpf-farm_location" label="Farm details" optional value={form.farm_location} onChange={set('farm_location')} error={errors.farm_location}
            placeholder="e.g. Sitio Gardunio, near the chapel" hint="Helps pickup buyers find the farm. Shown on the Farmers page, so don’t enter a house number." />
        </div>
      </section>

      {saveError && <p className="cf-note cf-note--error" role="alert">{saveError}</p>}
      <div className="cf-card fpf-bar">
        <p className="cf-hint">Crops are saved separately below.</p>
        <div className="cf-actions">
          <button type="button" className="cf-btn cf-btn--ghost" onClick={() => onDone(null)} disabled={busy}>Cancel</button>
          <button type="submit" className="cf-btn cf-btn--primary" disabled={busy || preparing}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>
    </form>
  )
}

// ---------- Crops I Grow ----------
// ---------- GCash payment details (shown to buyers who order from this farmer) ----------
// QR images are stored in a PRIVATE folder; only this farmer, their buyers and admins can open them.
function GcashSection() {
  const { profile, refreshProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [file, setFile] = useState(null)        // newly chosen QR image
  const [removeQr, setRemoveQr] = useState(false)
  const [preview, setPreview] = useState('')
  const [savedUrl, setSavedUrl] = useState('')
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    setSavedUrl('')
    if (profile.gcash_qr_path) signedUrl(QR_BUCKET, profile.gcash_qr_path).then((url) => !cancelled && setSavedUrl(url)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [profile.gcash_qr_path])

  useEffect(() => {
    if (!file) {
      setPreview('')
      return undefined
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function start() {
    setNumber(profile.gcash_number ?? '')
    setName(profile.gcash_name ?? '')
    setFile(null)
    setRemoveQr(false)
    setErrors({})
    setNotice(null)
    setEditing(true)
  }

  function pick(event) {
    const chosen = event.target.files[0]
    event.target.value = ''
    if (!chosen) return
    const problem = checkQrFile(chosen)
    setErrors((e) => ({ ...e, qr: problem }))
    if (!problem) {
      setFile(chosen)
      setRemoveQr(false)
    }
  }

  async function save(event) {
    event.preventDefault()
    const digits = number.replace(/[\s-]/g, '')
    const found = {
      number: digits ? checkPhone(digits) : '',
      name: name.trim() && (name.trim().length < 2 || name.trim().length > 80) ? 'Enter the name shown in GCash (2 to 80 characters).' : '',
    }
    Object.keys(found).forEach((k) => !found[k] && delete found[k])
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    let newPath = null
    try {
      if (file) newPath = await uploadQr(profile.user_id, file)
      const changes = { gcash_number: digits || null, gcash_name: name.trim() || null }
      if (newPath) changes.gcash_qr_path = newPath
      else if (removeQr) changes.gcash_qr_path = null
      const { error } = await supabase.from('profiles').update(changes).eq('user_id', profile.user_id)
      if (error) throw error
      if ((newPath || removeQr) && profile.gcash_qr_path) await removeFile(QR_BUCKET, profile.gcash_qr_path).catch(() => {})
    } catch (error) {
      if (newPath) await removeFile(QR_BUCKET, newPath).catch(() => {})
      setBusy(false)
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
      return
    }
    await refreshProfile()
    setBusy(false)
    setEditing(false)
    setNotice({ type: 'ok', text: newPath ? 'Your GCash details and QR code were saved.' : removeQr ? 'Your GCash details were saved and the QR code was removed.' : 'Your GCash details were saved.' })
  }

  const shownQr = preview || (!removeQr && savedUrl)
  return (
    <section className="cf-card acc__card fgc" id="gcash" aria-labelledby="fpf-gcash">
      <Head id="fpf-gcash" title="GCash payment details" text="Buyers who choose GCash see these after they place an order with you."
        action={!editing && <button type="button" className="cf-btn cf-btn--ghost acc__edit" onClick={start}>{profile.gcash_qr_path || profile.gcash_number ? 'Edit' : 'Add GCash details'}</button>} />
      {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      {editing ? (
        <form onSubmit={save} noValidate className="fgc__form">
          <div className="fgc__qr">
            {shownQr ? <img src={shownQr} alt="GCash QR code preview" className="fgc__img" /> : <span className="fgc__img fgc__img--none">No QR code</span>}
            <div className="fgc__qr-actions">
              <label className="cf-btn cf-btn--ghost fpf-photo__btn">
                {shownQr ? 'Replace QR code' : 'Upload QR code'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} aria-label="Upload GCash QR code" />
              </label>
              {shownQr && <button type="button" className="cf-link fo-link fo-link--danger" onClick={() => { setFile(null); setRemoveQr(true) }}>Remove QR code</button>}
              <p className="cf-hint">In GCash: Profile › My QR › Download. JPG, PNG or WEBP, up to 2 MB.</p>
              {errors.qr && <p className="cf-error">{errors.qr}</p>}
            </div>
          </div>
          <div className="cf-grid">
            <FormField id="gc-number" label="GCash Number" optional value={number} onChange={(e) => setNumber(e.target.value)} type="tel" inputMode="tel"
              placeholder={profile.contact_number || '09171234567'} error={errors.number} hint={`Empty = buyers see your contact number${profile.contact_number ? ` (${profile.contact_number})` : ''}.`} />
            <FormField id="gc-name" label="GCash Account Name" optional value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Felisa R." error={errors.name}
              hint="As shown in GCash, so buyers can check it before sending." />
          </div>
          <div className="cf-actions acc__actions">
            <button type="button" className="cf-btn cf-btn--ghost" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save GCash details'}</button>
          </div>
        </form>
      ) : (
        <div className="fgc__view">
          {savedUrl ? <img src={savedUrl} alt="Your GCash QR code" className="fgc__img" /> : <span className="fgc__img fgc__img--none">{profile.gcash_qr_path ? 'Loading…' : 'No QR code yet'}</span>}
          <dl className="acc-facts">
            <div><dt>GCash number</dt><dd>{profile.gcash_number || (profile.contact_number ? <>{profile.contact_number} <span className="fpf-vis">contact number</span></> : <span className="acc-missing">Not added yet</span>)}</dd></div>
            <div><dt>Account name</dt><dd>{profile.gcash_name || <span className="acc-missing">Not added yet</span>}</dd></div>
            <div><dt>QR code</dt><dd>{profile.gcash_qr_path ? 'Uploaded (private: only your buyers can see it)' : <span className="acc-missing">Not uploaded. Buyers will see only the number.</span>}</dd></div>
          </dl>
        </div>
      )}
    </section>
  )
}

function CropsSection() {
  const [crops, setCrops] = useState([])
  const [state, setState] = useState('loading')
  const [adding, setAdding] = useState(false)
  const [editId, setEditId] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  const load = useCallback(async () => {
    try {
      setCrops(await fetchMyCrops())
      setState('ready')
    } catch {
      setState('error')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function remove() {
    setBusy(true)
    try {
      await deleteCrop(removing.crop_id)
      setNotice({ type: 'ok', text: `${removing.crop_name} was removed.` })
      await load()
    } catch (error) {
      setNotice({ type: 'error', text: `Could not remove: ${error.message}` })
    }
    setBusy(false)
    setRemoving(null)
  }

  const full = crops.length >= MAX_CROPS

  return (
    <section className="cf-card acc__card fpc" id="crops" aria-labelledby="fpf-crops">
      <Head id="fpf-crops" title="Crops I Grow" text="Shown on your public profile. What buyers can order still comes from My Products."
        action={!adding && !full && state === 'ready' && (
          <button type="button" className="cf-btn cf-btn--ghost acc__edit" onClick={() => { setAdding(true); setEditId(null); setNotice(null) }}><Icon name="plus" /> Add crop</button>
        )} />
      {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      {state === 'error' && <p className="cf-note cf-note--error">Your crops could not be loaded. Please refresh the page.</p>}

      {adding && (
        <CropForm count={crops.length} onCancel={() => setAdding(false)}
          onSaved={async (name) => { setAdding(false); setNotice({ type: 'ok', text: `${name} was added to your crops.` }); await load() }} />
      )}

      {state === 'ready' && crops.length === 0 && !adding && (
        <p className="acc-missing">No crops listed yet. Add the crops you grow, for example rice (palay), corn, monggo or peanuts.</p>
      )}

      {crops.length > 0 && (
        <ul className="fpc-list">
          {crops.map((crop) => (
            <li key={crop.crop_id} className="fpc-item">
              {editId === crop.crop_id ? (
                <CropForm crop={crop} onCancel={() => setEditId(null)}
                  onSaved={async (name) => { setEditId(null); setNotice({ type: 'ok', text: `${name} was updated.` }); await load() }} />
              ) : (
                <>
                  <span className="fpc-item__icon" aria-hidden="true"><Icon name="leaf" size={15} /></span>
                  <div className="fpc-item__text">
                    <strong>{crop.crop_name}</strong>
                    {crop.description ? <p>{crop.description}</p> : <p className="acc-missing">No description</p>}
                  </div>
                  <div className="fpc-item__actions">
                    <button type="button" className="cf-link fo-link" onClick={() => { setEditId(crop.crop_id); setAdding(false); setNotice(null) }} aria-label={`Edit ${crop.crop_name}`}>Edit</button>
                    <button type="button" className="cf-link fo-link fo-link--danger" onClick={() => setRemoving(crop)} aria-label={`Remove ${crop.crop_name}`}>Remove</button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {full && <p className="cf-hint">You listed the maximum of {MAX_CROPS} crops.</p>}

      <ConfirmDialog
        open={Boolean(removing)}
        busy={busy}
        title="Remove this crop?"
        text={removing ? `${removing.crop_name} will no longer show on your public profile. Your products are not affected.` : ''}
        confirmLabel="Yes, remove"
        busyLabel="Removing…"
        cancelLabel="Keep it"
        onConfirm={remove}
        onCancel={() => !busy && setRemoving(null)}
      />
    </section>
  )
}

function CropForm({ crop, count = 0, onSaved, onCancel }) {
  const [name, setName] = useState(crop?.crop_name ?? '')
  const [description, setDescription] = useState(crop?.description ?? '')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const prefix = crop ? `crop-${crop.crop_id}` : 'crop-new'

  async function save(event) {
    event.preventDefault()
    const found = checkCrop(name, description)
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      if (crop) await updateCrop(crop.crop_id, { crop_name: name, description })
      else await addCrop({ crop_name: name, description, sort_order: count + 1 })
      setBusy(false)
      onSaved(name.trim())
    } catch (error) {
      setBusy(false)
      setErrors({ crop_name: error.message })
    }
  }

  return (
    <form className="fpc-form" onSubmit={save} noValidate aria-label={crop ? `Edit ${crop.crop_name}` : 'Add a crop'}>
      {!crop && (
        <div className="fpc-suggest" aria-label="Common crops">
          {CROP_SUGGESTIONS.map((s) => (
            <button key={s} type="button" className={name === s ? 'fpc-chip is-on' : 'fpc-chip'} onClick={() => setName(s)}>{s}</button>
          ))}
        </div>
      )}
      <div className="cf-grid">
        <FormField id={`${prefix}-name`} label="Crop Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={CROP_NAME_MAX}
          placeholder="e.g. Rice / Palay" error={errors.crop_name} />
        <div className="cf-field cf-field--wide">
          <label htmlFor={`${prefix}-desc`}>Short Description <span className="cf-opt">(optional)</span></label>
          <textarea id={`${prefix}-desc`} rows="2" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={CROP_DESC_MAX}
            placeholder="e.g. Locally grown rice cultivated on our farm in Sitio Gardunio." />
          <p className="cf-hint">{description.length} / {CROP_DESC_MAX} characters</p>
          {errors.description && <p className="cf-error">{errors.description}</p>}
        </div>
      </div>
      <div className="cf-actions acc__actions">
        <button type="button" className="cf-btn cf-btn--ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Saving…' : crop ? 'Save crop' : 'Add crop'}</button>
      </div>
    </form>
  )
}

// ---------- Account Settings (/farmer/settings) ----------
export function FarmerSettings() {
  const { profile } = useAuth()
  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell fpf">
        <FarmerNav />
        <header className="fm-head">
          <div>
            <h1>Account Settings</h1>
            <p className="fm-head__lead">Your sign-in details and password.</p>
          </div>
        </header>
        <section className="cf-card acc__card" aria-labelledby="fs-account">
          <Head id="fs-account" title="Account" />
          <dl className="acc-facts">
            <div><dt>Sign-in email</dt><dd>{profile.email}</dd></div>
            <div><dt>Account type</dt><dd>{ROLE_LABEL[profile.user_role]}</dd></div>
            <div><dt>Status</dt><dd><span className={`st st--${profile.account_status === 'active' ? 'completed' : 'pending'}`}>{STATUS_LABEL[profile.account_status]}</span></dd></div>
            {profile.created_at && <div><dt>Member since</dt><dd>{formatDate(profile.created_at.slice(0, 10))}</dd></div>}
          </dl>
          <p className="cf-hint">The email and account type can’t be changed here. Contact eFarm if they are wrong.</p>
        </section>
        <SecuritySection profile={profile} />
      </div>
    </div>
  )
}
