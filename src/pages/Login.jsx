import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import AuthScreen, { AuthField, RoleSwitch } from '../components/AuthScreen'
import { checkEmail, checkLoginPassword } from '../lib/validate'

// Login page. Figma: Login Page (Consumer) 86:669 and Login Page (Farmer) 86:491.
// /login?role=farmer shows the farmer version; anything else shows the consumer version.
// Decision F2: people log in with their EMAIL (Figma showed "Full name", which is not unique).
export default function Login() {
  const [searchParams, setSearchParams] = useSearchParams()
  const role = searchParams.get('role') === 'farmer' ? 'farmer' : 'consumer'
  const isFarmer = role === 'farmer'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')

  function changeRole(next) {
    setSearchParams(new URLSearchParams({ role: next }))
    setErrors({})
    setNotice('')
  }

  function handleSubmit(event) {
    event.preventDefault()
    const found = { email: checkEmail(email), password: checkLoginPassword(password) }
    setErrors(found)
    if (found.email || found.password) {
      setNotice('')
      return
    }
    // Phase 5 replaces this with a real Supabase sign-in (the password is never stored by us).
    setNotice('Your details look complete. Logging in will work once accounts are connected to the database in the next phase.')
  }

  function handleForgot() {
    setNotice('Password reset will send a link to your email once accounts are connected in the next phase.')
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
          <button type="button" className="auth-link" onClick={handleForgot}>
            Forgot Password
          </button>
        </div>

        {/* Figma: the farmer version has two buttons, the consumer version one wide button */}
        <div className="auth-form__buttons">
          {isFarmer ? (
            <>
              <button type="submit" className="auth-btn">Login</button>
              <Link to="/" className="auth-btn">Back to Home</Link>
            </>
          ) : (
            <button type="submit" className="auth-btn auth-btn--wide">Log in to your Account</button>
          )}
        </div>

        {notice && <p className="auth-notice" role="status">{notice}</p>}

        <p className="auth-or"><span>OR</span></p>
        <p className="auth-switch">
          Don’t have an account? <Link to={`/register?role=${role}`}>Sign up</Link>
        </p>
        <RoleSwitch role={role} onChange={changeRole} />
      </form>
    </AuthScreen>
  )
}
