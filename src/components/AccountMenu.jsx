import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import './AccountMenu.css'

// Yellow "Account" button with a Login / Register dropdown.
// Figma: Home > "Container / Button+Shadow+BackgroundColor" (332:228)
// and "Account Dropdown / Open" (352:219).
export default function AccountMenu() {
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)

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
        Account
        <svg width="10" height="10" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open && (
        <div className="account-menu__dropdown" role="menu">
          {/* Farmer or Consumer is chosen inside the Login / Register page */}
          <Link to="/login" role="menuitem" onClick={() => setOpen(false)}>Login</Link>
          <Link to="/register" role="menuitem" onClick={() => setOpen(false)}>Register</Link>
        </div>
      )}
    </div>
  )
}
