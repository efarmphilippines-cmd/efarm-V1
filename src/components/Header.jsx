import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import AccountMenu from './AccountMenu'
import { useCart } from '../context/CartContext'
import './Header.css'

// Site header. Same arrangement as the Figma design:
//   logo (left) · menu links (center) · cart, search, account (right)
// variant="overlay" (Home): transparent over the hero photo, turns white once the page is scrolled.
// variant="green"   (other pages): always white, because those pages have no hero photo behind it.
// Under 900 px the menu links move into a ☰ menu.
const NAV_ITEMS = [
  { label: 'HOME', to: '/' },
  { label: 'PRODUCTS', to: '/products' },
  { label: 'FARMERS', to: '/farmers' },
  { label: 'ABOUT US', to: '/about' },
  { label: 'CONTACT', to: '/contact' },
]

export default function Header({ variant = 'green' }) {
  const [query, setQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const searchRef = useRef(null)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { count } = useCart()
  const cartLabel = count > 0 ? `Shopping cart, ${count} items` : 'Shopping cart'
  const overlay = variant === 'overlay'

  // Home only: white background after the visitor scrolls a little
  useEffect(() => {
    if (!overlay) return
    function check() {
      setScrolled(window.scrollY > 24)
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [overlay])

  // Close the phone menu and search box whenever the page changes
  useEffect(() => {
    setMenuOpen(false)
    setSearchOpen(false)
  }, [pathname, search])

  // Escape closes the phone menu or the search box; clicking elsewhere closes the search box
  useEffect(() => {
    if (!menuOpen && !searchOpen) return
    function handleKey(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        setSearchOpen(false)
      }
    }
    function handleClick(event) {
      if (searchOpen && searchRef.current && !searchRef.current.contains(event.target)) setSearchOpen(false)
    }
    document.addEventListener('keydown', handleKey)
    document.addEventListener('mousedown', handleClick)
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.removeEventListener('mousedown', handleClick)
    }
  }, [menuOpen, searchOpen])

  // Put the cursor in the search box when it opens
  useEffect(() => {
    if (searchOpen) document.getElementById('header-search')?.focus()
  }, [searchOpen])

  function handleSearch(event) {
    event.preventDefault() // stop the browser from reloading the page
    const text = query.trim()
    setSearchOpen(false)
    navigate(text ? `/products?q=${encodeURIComponent(text)}` : '/products')
  }

  // Transparent only on Home, at the top, with nothing opened
  const solid = !overlay || scrolled || menuOpen || searchOpen
  const classes = ['site-header', `site-header--${variant}`, solid ? 'is-solid' : 'is-clear', menuOpen ? 'is-open' : '']

  return (
    <header className={classes.join(' ').trim()}>
      <div className="site-header__bar">
        <Link to="/" className="site-header__logo" aria-label="eFarm home">
          <img src="/images/logo.png" alt="eFarm" width="64" height="64" />
        </Link>

        <nav className="site-header__nav" id="site-menu" aria-label="Main">
          {NAV_ITEMS.map((item) => (
            <span key={item.to} className="site-header__nav-item">
              <NavLink to={item.to} end={item.to === '/'} className="site-header__link">
                {item.label}
              </NavLink>
            </span>
          ))}
        </nav>

        <div className="site-header__actions">
          <Link to="/cart" className="site-header__icon site-header__cart" aria-label={cartLabel}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="9" cy="20" r="1.4" />
              <circle cx="18" cy="20" r="1.4" />
              <path d="M2.5 3h2.6l2.4 11.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7H6.1" />
            </svg>
            {count > 0 && <span className="cart-badge" aria-hidden="true">{count}</span>}
          </Link>

          <div className="site-header__search-wrap" ref={searchRef}>
            <button
              type="button"
              className="site-header__icon site-header__search-toggle"
              aria-label="Search products"
              aria-expanded={searchOpen}
              aria-controls="header-search-box"
              onClick={() => {
                setSearchOpen(!searchOpen)
                setMenuOpen(false)
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.6-3.6" />
              </svg>
            </button>
            {searchOpen && (
              <form className="site-header__search" id="header-search-box" role="search" onSubmit={handleSearch}>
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
                <button type="submit" className="btn site-header__search-go">
                  Search
                </button>
              </form>
            )}
          </div>

          <AccountMenu />

          <button
            type="button"
            className="site-header__icon site-header__toggle"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => {
              setMenuOpen(!menuOpen)
              setSearchOpen(false)
            }}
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
