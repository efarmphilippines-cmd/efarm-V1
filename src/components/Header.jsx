import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import AccountMenu from './AccountMenu'
import CartDrawer from './CartDrawer'
import NotificationBell from './NotificationBell'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import './Header.css'

// The ONE shared site header, used by every public page through Layout.jsx.
//   logo (left) · menu links (center) · cart, search, account (right)
// At the top of every page the bar is fully transparent. Once the page is scrolled it gets a
// see-through sage tint with a light blur (.is-scrolled), so it stands apart from the content below.
// At the top it also checks what is behind it: over a dark photo it switches to light text.
// The cart icon opens the quick cart drawer (CartDrawer); the full Cart page is one click away.
// Under 900 px the menu links move into a ☰ menu.
// Photo strips and the footer are dark behind the bar: there the links turn light
const DARK_SECTIONS = '.home-fresh, .home-banner, .ugly-banner, .pricing, .farmers-why, .about-impact, .shop-banner, .site-footer'

const NAV_ITEMS = [
  { label: 'HOME', to: '/' },
  { label: 'PRODUCTS', to: '/products' },
  { label: 'FARMERS', to: '/farmers' },
  { label: 'ABOUT US', to: '/about' },
  { label: 'CONTACT', to: '/contact' },
]

export default function Header() {
  const [query, setQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [onDark, setOnDark] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const closeCart = useCallback(() => setCartOpen(false), [])
  const searchRef = useRef(null)
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const { count } = useCart()
  const { profile } = useAuth()
  const isConsumer = profile?.user_role === 'buyer'
  const cartLabel = count > 0 ? `Shopping cart, ${count} items` : 'Shopping cart'

  // Which kind of background is behind the bar right now? (checked while scrolling, at most once per frame)
  useEffect(() => {
    let frame = 0
    function check() {
      frame = 0
      const header = document.querySelector('.site-header')
      const y = header ? header.getBoundingClientRect().height / 2 : 38
      const behind = document.elementsFromPoint(window.innerWidth / 2, y).find((el) => !el.closest('.site-header'))
      setOnDark(Boolean(behind?.closest(DARK_SECTIONS)))
      setScrolled(window.scrollY > 24)
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(check)
    }
    const timer = setTimeout(check, 50) // after the new page has drawn
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [pathname])

  // Close the phone menu and search box whenever the page changes
  useEffect(() => {
    setMenuOpen(false)
    setSearchOpen(false)
    setCartOpen(false)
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

  // Transparent at the top; a light sage tint once scrolled (the tint keeps dark text readable everywhere)
  const classes = [
    'site-header',
    scrolled || menuOpen ? 'is-scrolled' : 'is-clear',
    onDark && !scrolled && !menuOpen ? 'is-on-dark' : '',
    menuOpen ? 'is-open' : '',
  ]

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
          <Link
            to="/cart"
            className="site-header__icon site-header__cart"
            aria-label={cartLabel}
            aria-haspopup="dialog"
            aria-expanded={cartOpen}
            onClick={(event) => {
              // Normal click opens the quick cart; Ctrl/Cmd-click still opens the Cart page in a new tab
              if (event.metaKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              setMenuOpen(false)
              setSearchOpen(false)
              setCartOpen(true)
            }}
          >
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

          {/* Consumers: order and payment notifications */}
          {(isConsumer || profile?.user_role === 'farmer') && <NotificationBell />}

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
      <CartDrawer open={cartOpen} onClose={closeCart} />
    </header>
  )
}
