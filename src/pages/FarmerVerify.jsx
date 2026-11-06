import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/AuthContext'
import FarmerNav, { Icon } from '../components/FarmerNav'
import { formatDateTime } from '../lib/orders'
import {
  verificationState, VERIFY_LABEL, checkIdFile, uploadId, removeIdDraft, submitVerification, idLink,
} from '../lib/verification'
import '../components/ConsumerForms.css'
import '../components/PaymentBox.css'
import './FarmerVerify.css'

// Verify your account (farmers) — /farmer/verify
// New farmers upload a valid government ID after their first login (email confirmation must come first,
// because only a logged-in user may write to private storage). An eFarm admin then approves or rejects.
// Until approved, the database refuses their products and orders.
export default function FarmerVerify() {
  const { profile, refreshProfile } = useAuth()
  const state = verificationState(profile)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [replacing, setReplacing] = useState(false)
  const [savedLink, setSavedLink] = useState('')

  useEffect(() => {
    if (!file || file.type === 'application/pdf') {
      setPreview('')
      return undefined
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => {
    let cancelled = false
    setSavedLink('')
    if (profile?.id_document_path) idLink(profile.id_document_path).then((u) => !cancelled && setSavedLink(u)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [profile?.id_document_path])

  function pick(event) {
    const chosen = event.target.files[0]
    event.target.value = ''
    if (!chosen) return
    const problem = checkIdFile(chosen)
    setError(problem)
    if (!problem) setFile(chosen)
  }

  async function submit(event) {
    event.preventDefault()
    if (!file) {
      setError('Choose a photo or PDF of your valid ID first.')
      return
    }
    setBusy(true)
    setNotice(null)
    let path = null
    try {
      path = await uploadId(profile.user_id, file)
      await submitVerification(path, file.type)
      await refreshProfile()
      setFile(null)
      setReplacing(false)
      setNotice({ type: 'ok', text: 'Your valid ID was sent. An eFarm admin will review your application. You will get a notification.' })
    } catch (err) {
      if (path) await removeIdDraft(path).catch(() => {})
      setNotice({ type: 'error', text: `Could not send your ID: ${err.message}` })
    }
    setBusy(false)
  }

  if (!profile) return null
  const canSend = state === 'needs_id' || state === 'rejected' || (state === 'pending' && replacing)

  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell fv">
        <FarmerNav />
        <header className="fm-head">
          <div>
            <p className="fm-head__kicker">{profile.farm_name || 'Farmer account'}</p>
            <h1>Verify your account</h1>
            <p className="fm-head__lead">eFarm checks every farmer before they can sell, so buyers know they are dealing with a real local farmer.</p>
          </div>
        </header>

        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}

        <ol className="fv-steps" aria-label="Verification steps">
          <Step done label="Account created" />
          <Step done={state !== 'needs_id'} current={state === 'needs_id' || state === 'rejected'} label="Valid ID sent" />
          <Step done={state === 'approved'} current={state === 'pending'} label="Admin review" />
          <Step done={state === 'approved'} label="Approved: start selling" />
        </ol>

        <section className="cf-card fv-card" aria-labelledby="fv-status">
          <div className="fv-status">
            <span className={`fv-pill fv-pill--${state}`}>{VERIFY_LABEL[state] ?? state}</span>
            <h2 id="fv-status">
              {state === 'approved' && 'Your farmer account is approved'}
              {state === 'pending' && 'Your application is being reviewed'}
              {state === 'needs_id' && 'Upload a valid government ID'}
              {state === 'rejected' && 'Your application was not approved'}
              {(state === 'suspended' || state === 'deleted') && 'This account is not active'}
            </h2>
          </div>

          {state === 'approved' && (
            <>
              <p>You can add products and receive orders.{profile.reviewed_at ? ` Approved ${formatDateTime(profile.reviewed_at)}.` : ''}</p>
              <Link to="/farmer/products?new=1" className="cf-btn cf-btn--primary"><Icon name="plus" /> Add your first product</Link>
            </>
          )}
          {state === 'pending' && (
            <p>You sent your ID {profile.id_submitted_at ? `on ${formatDateTime(profile.id_submitted_at)}` : ''}. An admin will check it, usually within a few days.
              You will get a notification when your account is approved. Meanwhile you can complete <Link to="/farmer/profile">your profile</Link>.</p>
          )}
          {state === 'rejected' && (
            <div className="fv-reason" role="alert">
              <strong>Reason from eFarm:</strong> {profile.verification_note || 'No reason was given.'}
              <p className="cf-hint">Please fix this and send a new photo or PDF of your valid ID below.</p>
            </div>
          )}
          {(state === 'suspended' || state === 'deleted') && <p>Please contact eFarm through the <Link to="/contact">Contact page</Link>.</p>}

          {profile.id_document_path && state !== 'needs_id' && (
            <p className="fv-saved">
              <Icon name="card" /> ID on file ({profile.id_document_type === 'application/pdf' ? 'PDF' : 'photo'})
              {savedLink && <> · <a href={savedLink} target="_blank" rel="noreferrer">View my ID ↗</a></>}
              <span className="cf-hint"> · Only you and eFarm admins can see it.</span>
            </p>
          )}
          {state === 'pending' && !replacing && (
            <button type="button" className="cf-link" onClick={() => setReplacing(true)}>Sent the wrong file? Replace it</button>
          )}

          {canSend && (
            <form className="fv-form" onSubmit={submit} noValidate>
              <p className="fv-form__title">Valid government ID</p>
              <p className="cf-hint">For example: PhilSys National ID, Driver’s License, UMID, Passport, Voter’s ID, Postal ID or Senior Citizen ID.
                The photo must show your name and face clearly. JPG, PNG or PDF, up to 5 MB.</p>
              {file ? (
                <div className="fv-chosen">
                  {preview ? <img src={preview} alt="Preview of your valid ID" className="fv-preview" /> : <span className="fv-preview fv-preview--pdf"><Icon name="card" size={22} /> {file.name}</span>}
                  <div className="fv-chosen__actions">
                    <label className="cf-link fv-file-link">
                      Replace
                      <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={pick} aria-label="Replace valid ID file" />
                    </label>
                    <button type="button" className="cf-link fv-remove" onClick={() => setFile(null)}>Remove</button>
                  </div>
                </div>
              ) : (
                <label className="pb__drop fv-drop">
                  <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={pick} aria-label="Upload valid ID" />
                  <span>Choose a photo or PDF of your ID</span>
                  <small>JPG, PNG or PDF · up to 5 MB</small>
                </label>
              )}
              {error && <p className="cf-error" role="alert">{error}</p>}
              <p className="cf-hint fv-privacy">Your ID is stored privately. It is only used by eFarm admins to confirm who you are, and is never shown to buyers.</p>
              <div className="fv-actions">
                {state === 'pending' && <button type="button" className="cf-btn cf-btn--ghost" onClick={() => { setReplacing(false); setFile(null) }} disabled={busy}>Cancel</button>}
                <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Sending…' : state === 'rejected' ? 'Send again for review' : 'Submit for review'}</button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  )
}

function Step({ done, current, label }) {
  return (
    <li className={done ? 'is-done' : current ? 'is-current' : ''}>
      <span className="fv-steps__dot" aria-hidden="true">{done ? '✓' : ''}</span>
      <span>{label}</span>
    </li>
  )
}
