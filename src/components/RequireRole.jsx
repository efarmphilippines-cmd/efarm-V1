import { Link, Navigate, useLocation } from 'react-router'
import { useAuth } from '../context/AuthContext'

// Protects a page. Logged-out visitors are sent to Sign In (admin pages: Administrator Sign In) and come back afterwards.
// Users with the wrong role see a short "no access" message.
// The database (RLS) protects the DATA too; this only keeps the screens tidy.
export default function RequireRole({ roles, children }) {
  const { session, profile, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <p className="page-message">Checking your account…</p>
  }

  if (!session) {
    const next = encodeURIComponent(location.pathname + (location.search || ''))
    // Admin pages send logged-out visitors to the separate Administrator Sign In page
    const loginPage = location.pathname.startsWith('/admin') ? '/admin/login' : '/login'
    return <Navigate to={`${loginPage}?next=${next}`} replace />
  }

  if (!profile) {
    return <p className="page-message">We could not load your account. Please refresh the page or log in again.</p>
  }

  if (roles && !roles.includes(profile.user_role)) {
    return (
      <div className="page-message">
        <p>This page is not available for your account.</p>
        <Link to="/" className="btn btn--yellow">Back to Home</Link>
      </div>
    )
  }

  return children
}
