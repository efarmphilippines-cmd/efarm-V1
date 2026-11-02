import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import AuthScreen, { AuthField, ShieldIcon, ArrowLeft } from '../components/AuthScreen'
import { checkEmail, checkLoginPassword } from '../lib/validate'
import { supabase, setRememberMe } from '../lib/supabase'
import { useAuth, friendlyAuthError } from '../context/AuthContext'
import { safeNext } from './Login'

// Administrator Sign In (/admin/login), reached from "Sign in as admin →" on the Sign In page.
// It uses the SAME Supabase login as everyone else (no second login system).
// After the password is accepted we ask the DATABASE whether this account is an admin:
// public.is_admin() checks profiles.user_role = 'admin' AND account_status = 'active' for the
// logged-in user (auth.uid()). That answer cannot be faked from the browser.
// Not an admin? We sign the account out again and explain where to sign in instead.
// The admin pages stay protected the same way as before: RequireRole on the screens,
// and RLS policies built on is_admin() on the data.
export default function AdminLogin() {
  const [searchParams] = useSearchParams()
  const nextParam = safeNext(searchParams.get('next'))
  const next = nextParam.startsWith('/admin') ? nextParam : '/admin'

  const { session, profile, loading, signOut } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  // Already signed in as an active admin? Straight to the dashboard.
  if (!busy && !loading && session && profile?.user_role === 'admin' && profile.account_status === 'active') {
    return <Navigate to={next} replace />
  }
  const signedInAsOther = !busy && !loading && session && profile && profile.user_role !== 'admin'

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
    setRememberMe(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setNotice({ type: 'error', text: friendlyAuthError(error) })
      setBusy(false)
      return
    }

    // Trusted check, done by the database for the account that just signed in
    const { data: isAdmin, error: checkError } = await supabase.rpc('is_admin')
    if (checkError || isAdmin !== true) {
      await signOut()
      setPassword('')
      setNotice({
        type: 'error',
        text: checkError
          ? 'We could not confirm administrator access right now. Please try again.'
          : 'This account does not have administrator access. Farmers and consumers can sign in on the regular Sign In page.',
      })
      setBusy(false)
      return
    }

    navigate(next, { replace: true })
  }

  return (
    <AuthScreen
      variant="admin"
      titleTop="eFarm"
      titleHighlight="Administration"
      lead="For eFarm administrators: approve farmers, manage products and orders, and update market prices."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="auth-form__head auth-form__head--admin">
          <span className="auth-admin-badge">
            <ShieldIcon />
            Administrator
          </span>
          <h2>Administrator Sign In</h2>
          <p>Only accounts with administrator access can sign in here.</p>
        </div>

        {signedInAsOther && (
          <p className="auth-notice" role="status">
            You are currently signed in with a {profile.user_role === 'farmer' ? 'farmer' : 'consumer'} account.
            Signing in here with an administrator account will replace it.
          </p>
        )}

        <AuthField
          id="admin-email"
          label="Admin Email"
          icon="/images/auth/icon-email.png"
          type="email"
          autoComplete="username"
          placeholder="Enter your admin email"
          value={email}
          onChange={(e) => { setEmail(e.target.value); clearError('email') }}
          error={errors.email}
        />
        <AuthField
          id="admin-password"
          label="Password"
          icon="/images/auth/icon-password.png"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); clearError('password') }}
          error={errors.password}
        />

        <div className="auth-form__row auth-form__row--end">
          <Link to="/forgot-password" className="auth-link">Forgot password?</Link>
        </div>

        <div className="auth-form__buttons">
          <button type="submit" className="auth-btn auth-btn--wide" disabled={busy}>
            {busy ? 'Checking access…' : 'Sign In as Administrator'}
          </button>
        </div>

        {notice && (
          <p className={notice.type === 'error' ? 'auth-notice auth-notice--error' : 'auth-notice'} role="alert">
            {notice.text}
          </p>
        )}

        <div className="auth-back">
          <Link to="/login" className="auth-back-link">
            <ArrowLeft /> Back to User Sign In
          </Link>
        </div>
      </form>
    </AuthScreen>
  )
}
