import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth, homeFor } from '../context/AuthContext'
import './AccountMenu.css'

// Yellow "Account" button with a Login / Register dropdown.
// Figma: Home > "Container / Button+Shadow+BackgroundColor" (332:228)
// and "Account Dropdown / Open" (352:219).
export default function AccountMenu() {
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)
  const { session, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const loggedIn = Boolean(session && profile)
  const firstName = profile?.full_name?.split(' ')[0] || 'Account'

  async function handleLogout() {
    setOpen(false)
    await signOut()
    navigate('/', { replace: true })
  }

  // Close the menu when the user clicks outside it or presses Escape.
  useEffect(() => {
    if (!open) return
    function handleClick(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) setOpen(false)
    }
    function handleKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div className="account-menu" ref={menuRef}>
      <button
        type="button"
        className="account-menu__button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="5" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M2.5 14.5c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        {loggedIn ? firstName : 'Account'}
        <svg width="10" height="10" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open && (
        <div className="account-menu__dropdown" role="menu">
          {loggedIn ? (
            <>
              {profile.user_role === 'admin' && (
                <Link to="/admin" role="menuitem" onClick={() => setOpen(false)}>Admin Dashboard</Link>
              )}
              {profile.user_role === 'farmer' && (
                <>
                  <Link to={homeFor(profile)} role="menuitem" onClick={() => setOpen(false)}>Farmer Dashboard</Link>
                  <Link to="/farmer/orders" role="menuitem" onClick={() => setOpen(false)}>Orders</Link>
                  <Link to="/farmer/products" role="menuitem" onClick={() => setOpen(false)}>My Products</Link>
                </>
              )}
              {profile.user_role === 'buyer' && (
                <>
                  <Link to="/orders" role="menuitem" onClick={() => setOpen(false)}>My Orders</Link>
                  <Link to="/account/refunds" role="menuitem" onClick={() => setOpen(false)}>Refund Requests</Link>
                  <Link to="/account/reports" role="menuitem" onClick={() => setOpen(false)}>Feedback &amp; Reports</Link>
                </>
              )}
              <Link to="/account" role="menuitem" onClick={() => setOpen(false)}>My Account</Link>
              <button type="button" role="menuitem" onClick={handleLogout}>Log out</button>
            </>
          ) : (
            <>
              {/* Farmer or Consumer is chosen inside the Login / Register page */}
              <Link to="/login" role="menuitem" onClick={() => setOpen(false)}>Login</Link>
              <Link to="/register" role="menuitem" onClick={() => setOpen(false)}>Register</Link>
            </>
          )}
        </div>
      )}
    </div>
  )
}
