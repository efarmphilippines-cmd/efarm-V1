import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import AuthScreen, { AuthField, RoleSwitch } from '../components/AuthScreen'
import { checkEmail, checkLoginPassword } from '../lib/validate'
import { supabase, setRememberMe } from '../lib/supabase'
import { useAuth, homeFor, friendlyAuthError } from '../context/AuthContext'

// Login page. Figma: Login Page (Consumer) 86:669 and Login Page (Farmer) 86:491.
// /login?role=farmer shows the farmer version; anything else shows the consumer version.
// The switch only changes the screen: where you go after logging in depends on the role
// saved in the database, so nobody can log in "as" a role they do not have.
// Decision F2: people log in with their EMAIL.
const BLOCKED = {
  rejected: 'Your farmer application was not approved. Please contact eFarm if you think this is a mistake.',
  suspended: 'Your account is suspended. Please contact eFarm for help.',
}

export default function Login() {
  const [searchParams, setSearchParams] = useSearchParams()
  const role = searchParams.get('role') === 'farmer' ? 'farmer' : 'consumer'
  const isFarmer = role === 'farmer'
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

  function changeRole(nextRole) {
    const params = new URLSearchParams({ role: nextRole })
    if (next) params.set('next', next)
    setSearchParams(params)
    setErrors({})
    setNotice(null)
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

    navigate(next || homeFor(userProfile), { replace: true })
  }

  return (
    <AuthScreen
      role={role}
      titleTop="Welcome Back"
      titleBefore="to "
      titleHighlight="eFarm!"
      lead={isFarmer ? 'Let’s continue growing a better tomorrow.' : 'Sign in to your account and discover fresh local produce from trusted farmers.'}
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="auth-form__head">
          <h2>
            {isFarmer ? 'Login as a Farmer' : 'Login as a Consumer'}
            <img src="/images/auth/icon-sprout.png" alt="" className="auth-sprout" />
          </h2>
          <p>{isFarmer ? 'Access your account to manage your farm and stay connected.' : 'Access your account to shop fresh produce and track your orders.'}</p>
        </div>

        <AuthField
          id="login-email"
          label="Email Address"
          icon="/images/auth/icon-email.png"
          type="email"
          autoComplete="email"
          placeholder="Enter your email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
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
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />

        <div className="auth-form__row">
          <label className="auth-check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Remember me
          </label>
          <Link to="/forgot-password" className="auth-link">Forgot Password</Link>
        </div>

        {/* Figma: the farmer version has two buttons, the consumer version one wide button */}
        <div className="auth-form__buttons">
          {isFarmer ? (
            <>
              <button type="submit" className="auth-btn" disabled={busy}>{busy ? 'Logging in…' : 'Login'}</button>
              <Link to="/" className="auth-btn">Back to Home</Link>
            </>
          ) : (
            <button type="submit" className="auth-btn auth-btn--wide" disabled={busy}>
              {busy ? 'Logging in…' : 'Log in to your Account'}
            </button>
          )}
        </div>

        {notice && (
          <p className={notice.type === 'error' ? 'auth-notice auth-notice--error' : 'auth-notice'} role="alert">
            {notice.text}
          </p>
        )}

        <p className="auth-or"><span>OR</span></p>
        <p className="auth-switch">
          Don’t have an account? <Link to={`/register?role=${role}`}>Sign up</Link>
        </p>
        <RoleSwitch role={role} onChange={changeRole} />
      </form>
    </AuthScreen>
  )
}

// Only allow going back to a page on THIS website after login
function safeNext(value) {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return ''
  return value
}
