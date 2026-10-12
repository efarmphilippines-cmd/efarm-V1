import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router'
import './Header.css'

// Green site header used on Products, Farmers, About us and Contact.
// Figma frame: Products > Header > Background (node 120:136).
const NAV_ITEMS = [
  { label: 'HOME', to: '/' },
  { label: 'PRODUCTS', to: '/products' },
  { label: 'FARMERS', to: '/farmers' },
  { label: 'ABOUT US', to: '/about' },
  { label: 'CONTACT', to: '/contact' },
]

export default function Header() {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()

  function handleSearch(event) {
    event.preventDefault() // stop the browser from reloading the page
    const text = query.trim()
    navigate(text ? `/products?q=${encodeURIComponent(text)}` : '/products')
  }

  return (
    <header className="site-header">
      <div className="site-header__bar">
        <Link to="/" className="site-header__logo" aria-label="eFarm home">
          <img src="/images/logo.png" alt="eFarm" width="65" height="65" />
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
            <img src="/images/icon-search.png" alt="" width="21" height="29" />
          </button>
        </form>

        <Link to="/cart" className="site-header__cart" aria-label="Shopping cart">
          <img src="/images/icon-cart.png" alt="" width="46" height="60" />
        </Link>
      </div>
    </header>
  )
}
