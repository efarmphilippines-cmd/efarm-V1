import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import AccountMenu from './AccountMenu'
import { useCart } from '../context/CartContext'
import './Header.css'

// Site header (UI refresh): one clean white bar on every public page.
//  Desktop: logo · menu links · search · cart · account
//  Phone/tablet (under 900 px): logo · cart · account · ☰ — the ☰ button opens the links and search.
// `variant` is still accepted from Layout.jsx so nothing else has to change;
// the Home page just gets the same bar as the other pages now.
const NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'Products', to: '/products' },
  { label: 'Farmers', to: '/farmers' },
  { label: 'About Us', to: '/about' },
  { label: 'Contact', to: '/contact' },
]

export default function Header({ variant = 'green' }) {
  const [query, setQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { count } = useCart()
  const cartLabel = count > 0 ? `Shopping cart, ${count} items` : 'Shopping cart'

  // Close the phone menu whenever the page changes
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname, search])

  // Close the phone menu with the Escape key
  useEffect(() => {
    if (!menuOpen) return
    function handleKey(event) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [menuOpen])

  function handleSearch(event) {
    event.preventDefault() // stop the browser from reloading the page
    const text = query.trim()
    setMenuOpen(false)
    navigate(text ? `/products?q=${encodeURIComponent(text)}` : '/products')
  }

  return (
    <header className={`site-header site-header--${variant}${menuOpen ? ' is-open' : ''}`}>
      <div className="site-header__bar">
        <Link to="/" className="site-header__logo" aria-label="eFarm home">
          <img src="/images/logo.png" alt="eFarm" width="48" height="48" />
        </Link>

        <div className="site-header__panel" id="site-menu">
          <nav className="site-header__nav" aria-label="Main">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/'} className="site-header__link">
                {item.label}
              </NavLink>
            ))}
          </nav>

          <form className="site-header__search" role="search" onSubmit={handleSearch}>
            <label htmlFor="header-search" className="sr-only">
              Search products
            </label>
            <input
              id="header-search"
              type="search"
              placeholder="Search products..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="submit" aria-label="Search">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.6-3.6" />
              </svg>
            </button>
          </form>
        </div>

        <div className="site-header__actions">
          <Link to="/cart" className="site-header__cart" aria-label={cartLabel}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="9" cy="20" r="1.4" />
              <circle cx="18" cy="20" r="1.4" />
              <path d="M2.5 3h2.6l2.4 11.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7H6.1" />
            </svg>
            {count > 0 && <span className="cart-badge" aria-hidden="true">{count}</span>}
          </Link>
          <AccountMenu />
          <button
            type="button"
            className="site-header__toggle"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>
    </header>
  )
}
