import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import AuthScreen, { AuthField, PasswordChecklist } from '../components/AuthScreen'
import { checkEmail, checkNewPassword, checkConfirm } from '../lib/validate'
import { supabase } from '../lib/supabase'
import { useAuth, homeFor, friendlyAuthError } from '../context/AuthContext'

// Reset password (a screen not in Figma, designed in the same style — decision D9).
// Step 1 /forgot-password : the user types their email; Supabase emails them a reset link.
// Step 2 /reset-password  : the link opens this page already logged in; they choose a new password.

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    const problem = checkEmail(email)
    setError(problem)
    setNotice(null)
    if (problem) return
    if (!supabase) {
      setNotice({ type: 'error', text: 'The website is not connected to the database (.env.local is missing).' })
      return
    }
    setBusy(true)
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setBusy(false)
    if (resetError) {
      setNotice({ type: 'error', text: friendlyAuthError(resetError) })
      return
    }
    // Same message whether or not the email has an account, so nobody can use this page to check emails
    setNotice({
      type: 'ok',
      text: `If ${email.trim()} has an eFarm account, a password reset link is on its way. Check your inbox and Spam folder.`,
    })
  }

  return (
    <AuthScreen titleTop="Forgot your" titleHighlight="password?" lead="No worries. We will email you a link to set a new one.">
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="auth-form__head">
          <h2>
            Reset Password
            <img src="/images/auth/icon-sprout.png" alt="" className="auth-sprout" />
          </h2>
          <p>Enter the email you used to register.</p>
        </div>
        <AuthField id="forgot-email" label="Email Address" icon="/images/auth/icon-email.png" type="email" autoComplete="email"
          placeholder="Enter your email address" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
        <div className="auth-form__buttons">
          <button type="submit" className="auth-btn" disabled={busy}>{busy ? 'Sending…' : 'Send Reset Link'}</button>
          <Link to="/login" className="auth-btn">Back to Login</Link>
        </div>
        {notice && (
          <p className={notice.type === 'error' ? 'auth-notice auth-notice--error' : 'auth-notice'} role="alert">{notice.text}</p>
        )}
      </form>
    </AuthScreen>
  )
}

export function ResetPassword() {
  const { session, loading, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    const found = { password: checkNewPassword(password), confirm: checkConfirm(password, confirm) }
    setErrors(found)
    setNotice(null)
    if (found.password || found.confirm) return
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setBusy(false)
      setNotice({ type: 'error', text: friendlyAuthError(error) })
      return
    }
    const profile = await refreshProfile()
    setBusy(false)
    setNotice({ type: 'ok', text: 'Your password was changed.' })
    setTimeout(() => navigate(homeFor(profile), { replace: true }), 1200)
  }

  return (
    <AuthScreen titleTop="Choose a new" titleHighlight="password" lead="Use at least 8 characters with a letter and a number.">
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="auth-form__head">
          <h2>
            New Password
            <img src="/images/auth/icon-sprout.png" alt="" className="auth-sprout" />
          </h2>
          <p>You opened this page from the link in your email.</p>
        </div>

        {loading ? (
          <p className="auth-notice">Checking your reset link…</p>
        ) : !session ? (
          <p className="auth-notice auth-notice--error">
            This reset link is invalid or has expired. <Link to="/forgot-password">Request a new link</Link>.
          </p>
        ) : (
          <>
            <AuthField id="new-password" label="New Password" icon="/images/auth/icon-password.png" type="password" autoComplete="new-password"
              placeholder="Create a new password" value={password} onChange={(e) => { setPassword(e.target.value); setErrors({ ...errors, password: '' }) }} error={errors.password} />
            <PasswordChecklist id="new-password-rules" password={password} confirm={confirm} />
            <AuthField id="new-confirm" label="Confirm New Password" icon="/images/auth/icon-confirm.png" type="password" autoComplete="new-password"
              placeholder="Type it again" value={confirm} onChange={(e) => { setConfirm(e.target.value); setErrors({ ...errors, confirm: '' }) }} error={errors.confirm} />
            <div className="auth-form__buttons">
              <button type="submit" className="auth-btn" disabled={busy}>{busy ? 'Saving…' : 'Save New Password'}</button>
            </div>
          </>
        )}
        {notice && (
          <p className={notice.type === 'error' ? 'auth-notice auth-notice--error' : 'auth-notice'} role="alert">{notice.text}</p>
        )}
      </form>
    </AuthScreen>
  )
}
