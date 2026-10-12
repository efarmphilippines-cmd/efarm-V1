import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import AccountMenu from './AccountMenu'
import { useCart } from '../context/CartContext'
import './Header.css'

// Site header, two versions from Figma:
//  - variant="green"   : green bar used on Products, Farmers, About us, Contact (node 120:136)
//  - variant="overlay" : transparent header drawn over the Home hero photo (Home page, top)
const NAV_ITEMS = [
  { label: 'HOME', to: '/' },
  { label: 'PRODUCTS', to: '/products' },
  { label: 'FARMERS', to: '/farmers' },
  { label: 'ABOUT US', to: '/about' },
  { label: 'CONTACT', to: '/contact' },
]

export default function Header({ variant = 'green' }) {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const { count } = useCart()
  const cartLabel = count > 0 ? `Shopping cart, ${count} items` : 'Shopping cart'
  const badge = count > 0 && <span className="cart-badge" aria-hidden="true">{count}</span>

  function handleSearch(event) {
    event.preventDefault() // stop the browser from reloading the page
    const text = query.trim()
    navigate(text ? `/products?q=${encodeURIComponent(text)}` : '/products')
  }

  return (
    <header className={`site-header site-header--${variant}`}>
      <div className="site-header__bar">
        <Link to="/" className="site-header__logo" aria-label="eFarm home">
          <img src="/images/logo.png" alt="eFarm" />
        </Link>

        <nav className="site-header__nav" aria-label="Main">
          {NAV_ITEMS.map((item, index) => (
            <span key={item.to} className="site-header__nav-item">
              <NavLink to={item.to} end={item.to === '/'} className="site-header__link">
                {item.label}
              </NavLink>
              {index < NAV_ITEMS.length - 1 && (
                <img src="/images/nav-dot.png" alt="" className="site-header__dot" width="13" height="9" />
              )}
            </span>
          ))}
        </nav>

        {variant === 'green' ? (
          <>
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
                <img src="/images/icon-search.png" alt="" width="16" height="22" />
              </button>
            </form>
            <Link to="/cart" className="site-header__cart" aria-label={cartLabel}>
              <img src="/images/icon-cart.png" alt="" />
              {badge}
            </Link>
            <AccountMenu />
          </>
        ) : (
          <div className="site-header__tools">
            <Link to="/cart" className="site-header__icon-link site-header__cart-link" aria-label={cartLabel}>
              <img src="/images/icon-cart.png" alt="" width="34" height="44" />
              {badge}
            </Link>
            <Link to="/products" className="site-header__icon-link" aria-label="Search products">
              <img src="/images/icon-search.png" alt="" width="22" height="31" />
            </Link>
            <AccountMenu />
          </div>
        )}
      </div>
    </header>
  )
}
