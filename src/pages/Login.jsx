import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import AuthScreen, { AuthField } from '../components/AuthScreen'
import { checkEmail, checkLoginPassword } from '../lib/validate'
import { supabase, setRememberMe } from '../lib/supabase'
import { useAuth, homeFor, friendlyAuthError } from '../context/AuthContext'
import { afterSignIn } from '../lib/profileSetup'

// Sign In page for Farmers and Consumers (one form for both).
// Nobody picks "Farmer" or "Consumer" here: after Supabase checks the email and password,
// we read that user's row in the profiles table (user_role + account_status) and send them
// to the right place with homeFor(). The browser never decides the role, and the database
// (RLS + the profile trigger) stops anyone from changing their own role.
// Administrators have their own page: /admin/login ("Sign in as admin →" below the form).
// Old links like /login?role=farmer still work (the role part is simply ignored).
// Decision F2: people log in with their EMAIL.
export const BLOCKED = {
  rejected: 'Your farmer application was not approved. Please contact eFarm if you think this is a mistake.',
  suspended: 'This account has been deactivated. Please contact eFarm for help.',
  deleted: 'This account was deleted.',
}

export default function Login() {
  const [searchParams] = useSearchParams()
  const next = safeNext(searchParams.get('next'))

  const { session, profile, loading, signOut } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  // Already logged in? Go straight to your page.
  if (!busy && !loading && session && profile && !BLOCKED[profile.account_status]) {
    return <Navigate to={next || homeFor(profile)} replace />
  }

  // Typing clears that box's old error
  function clearError(field) {
    if (errors[field]) setErrors((current) => ({ ...current, [field]: '' }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const found = { email: checkEmail(email), password: checkLoginPassword(password) }
    setErrors(found)
    setNotice(null)
    if (found.email || found.password) return
    if (!supabase) {
      setNotice({ type: 'error', text: 'The website is not connected to the database (.env.local is missing).' })
      return
    }

    setBusy(true)
    setRememberMe(remember)
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setNotice({ type: 'error', text: friendlyAuthError(error) })
      setBusy(false)
      return
    }

    // The account type comes from the DATABASE (profiles.user_role), not from anything on this page
    const { data: userProfile } = await supabase.from('profiles').select('*').eq('user_id', data.user.id).maybeSingle()
    if (!userProfile) {
      await signOut()
      setNotice({ type: 'error', text: 'Your account has no profile yet. Please contact eFarm.' })
      setBusy(false)
      return
    }
    if (BLOCKED[userProfile.account_status]) {
      await signOut()
      setNotice({ type: 'error', text: BLOCKED[userProfile.account_status] })
      setBusy(false)
      return
    }

    // Consumers with no contact number / address yet are invited to complete their profile first
    navigate(afterSignIn(userProfile, next, homeFor(userProfile)), { replace: true })
  }

  return (
    <AuthScreen
      titleTop="Welcome Back"
      titleBefore="to "
      titleHighlight="eFarm!"
      lead="Sign in to shop fresh local produce or manage your farm. We’ll take you to the right place for your account."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="auth-form__head">
          <h2>
            Sign In
            <img src="/images/auth/icon-sprout.png" alt="" className="auth-sprout" />
          </h2>
          <p>Use the email and password you registered with.</p>
        </div>

        <AuthField
          id="login-email"
          label="Email Address"
          icon="/images/auth/icon-email.png"
          type="email"
          autoComplete="email"
          placeholder="Enter your email address"
          value={email}
          onChange={(e) => { setEmail(e.target.value); clearError('email') }}
          error={errors.email}
        />
        <AuthField
          id="login-password"
          label="Password"
          icon="/images/auth/icon-password.png"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); clearError('password') }}
          error={errors.password}
        />

        <div className="auth-form__row">
          <label className="auth-check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember me
          </label>
          <Link to="/forgot-password" className="auth-link">Forgot password?</Link>
        </div>

        <div className="auth-form__buttons">
          <button type="submit" className="auth-btn auth-btn--wide" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign In'}
          </button>
        </div>

        {notice && (
          <p className={notice.type === 'error' ? 'auth-notice auth-notice--error' : 'auth-notice'} role="alert">
            {notice.text}
          </p>
        )}

        <p className="auth-switch">
          Don’t have an account? <Link to="/register">Create one</Link>
        </p>

        <div className="auth-admin">
          <Link to={next.startsWith('/admin') ? `/admin/login?next=${encodeURIComponent(next)}` : '/admin/login'} className="auth-admin-link">
            Sign in as admin <span className="auth-admin-link__arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      </form>
    </AuthScreen>
  )
}

// Only allow going back to a page on THIS website after login
export function safeNext(value) {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return ''
  return value
}
