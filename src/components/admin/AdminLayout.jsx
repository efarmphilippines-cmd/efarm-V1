import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context/AuthContext'
import { fetchAdminData } from '../../lib/adminReports'
import FarmerAvatar from '../FarmerAvatar'
import {
  HomeIcon, CartIcon, LeafIcon, TractorIcon, UserIcon, BoxIcon, ChartIcon, ShieldIcon, TagIcon,
  BellIcon, SearchIcon, ChevronDown, GlobeIcon, LogOutIcon, MenuIcon,
} from './AdminIcons'
import './Admin.css'

// Admin panel frame (Figma: efarm-dashboard 1 and the other admin frames):
// green top bar with search, notifications and the admin's name, and the left menu.
// It loads the admin data ONCE; every admin page reads it with useAdminData().
// The database (RLS) only gives these rows to admins.

const MENU = [
  { to: '/admin', label: 'Dashboard', icon: HomeIcon, end: true },
  { to: '/admin/orders', label: 'Orders', icon: CartIcon },
  { to: '/admin/products', label: 'Products', icon: LeafIcon },
  { to: '/admin/farmers', label: 'Farmers', icon: TractorIcon },
  { to: '/admin/users', label: 'User', icon: UserIcon },
  { to: '/admin/inventory', label: 'Inventory', icon: BoxIcon },
  { to: '/admin/prices', label: 'Market Prices', icon: TagIcon },
  { to: '/admin/reports', label: 'Reports', icon: ChartIcon },
  { to: '/admin/admins', label: 'Admin', icon: ShieldIcon },
]

const AdminData = createContext(null)
export const useAdminData = () => useContext(AdminData)

export default function AdminLayout() {
  const [data, setData] = useState(null)
  const [state, setState] = useState('loading')
  const [menuOpen, setMenuOpen] = useState(false)
  const { pathname, search } = useLocation()

  const reload = useCallback(async () => {
    try {
      setData(await fetchAdminData())
      setState('ready')
    } catch {
      setState((s) => (s === 'ready' ? 'ready' : 'error'))
      throw new Error('The latest data could not be loaded. Please refresh the page.')
    }
  }, [])

  useEffect(() => {
    reload().catch(() => {})
  }, [reload])

  // Close the phone menu after moving to another page
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  return (
    <AdminData.Provider value={{ data, state, reload }}>
      <div className="admin">
        <TopBar data={data} onMenu={() => setMenuOpen((o) => !o)} menuOpen={menuOpen} />
        <aside className={menuOpen ? 'admin-side is-open' : 'admin-side'} aria-label="Admin menu">
          <nav>
            <ul>
              {MENU.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'admin-side__link is-active' : 'admin-side__link')}>
                    <Icon size={20} />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <main className="admin-main" id="admin-main">
          {state === 'loading' && <p className="admin-loading">Loading admin data…</p>}
          {state === 'error' && (
            <div className="admin-loading">
              <p>The admin data could not be loaded. Please check your internet connection.</p>
              <button type="button" className="btn btn--green btn--small" onClick={() => { setState('loading'); reload().catch(() => {}) }}>Try again</button>
            </div>
          )}
          {/* key: a new web address (for example ?status=Pending from the bell) starts the page fresh */}
          {state === 'ready' && <div key={pathname + search}><Outlet /></div>}
        </main>
      </div>
    </AdminData.Provider>
  )
}

// A dropdown that closes when you click outside it or press Escape
function useDropdown() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const click = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', click)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', click)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return { open, setOpen, ref }
}

function TopBar({ data, onMenu, menuOpen }) {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const bell = useDropdown()
  const me = useDropdown()

  const pendingFarmers = data ? data.profiles.filter((p) => p.user_role === 'farmer' && p.account_status === 'pending').length : 0
  const pendingOrders = data ? data.orders.filter((o) => o.order_status === 'Pending').length : 0
  const alerts = pendingFarmers + pendingOrders

  function search(event) {
    event.preventDefault()
    const q = query.trim()
    if (q) navigate(`/admin/search?q=${encodeURIComponent(q)}`)
  }

  async function logout() {
    me.setOpen(false)
    await signOut()
    navigate('/', { replace: true })
  }

  return (
    <header className="admin-top">
      <button type="button" className="admin-top__menu" onClick={onMenu} aria-expanded={menuOpen} aria-label="Open admin menu">
        <MenuIcon size={24} />
      </button>
      <Link to="/" className="admin-top__logo" aria-label="eFarm website">
        <img src="/images/logo.png" alt="eFarm" />
      </Link>

      <form className="admin-top__search" role="search" onSubmit={search}>
        <SearchIcon size={16} />
        <label htmlFor="admin-search" className="sr-only">Search orders, products, farmers</label>
        <input id="admin-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search orders, products, farmers..." />
      </form>

      <div className="admin-top__right">
        <div className="admin-drop" ref={bell.ref}>
          <button type="button" className="admin-top__bell" aria-expanded={bell.open} aria-label={`Notifications: ${alerts}`}
            onClick={() => bell.setOpen(!bell.open)}>
            <BellIcon size={22} />
            {alerts > 0 && <span className="admin-top__badge">{alerts > 99 ? '99+' : alerts}</span>}
          </button>
          {bell.open && (
            <div className="admin-drop__panel admin-drop__panel--wide" role="menu">
              <p className="admin-drop__title">Needs attention</p>
              {alerts === 0 && <p className="admin-drop__empty">Nothing waiting right now.</p>}
              {pendingFarmers > 0 && (
                <Link role="menuitem" to="/admin/farmers?status=pending" onClick={() => bell.setOpen(false)}>
                  {pendingFarmers} farmer {pendingFarmers === 1 ? 'application is' : 'applications are'} waiting for approval
                </Link>
              )}
              {pendingOrders > 0 && (
                <Link role="menuitem" to="/admin/orders?status=Pending" onClick={() => bell.setOpen(false)}>
                  {pendingOrders} {pendingOrders === 1 ? 'order is' : 'orders are'} waiting for the farmer to confirm
                </Link>
              )}
            </div>
          )}
        </div>

        <span className="admin-top__divider" aria-hidden="true" />

        <div className="admin-drop" ref={me.ref}>
          <button type="button" className="admin-top__me" aria-expanded={me.open} onClick={() => me.setOpen(!me.open)}>
            <FarmerAvatar farmer={profile} className="admin-avatar admin-avatar--top" />
            <span className="admin-top__name">
              <strong>{profile.full_name.split(' ')[0]}</strong>
              <small>Administrator</small>
            </span>
            <ChevronDown size={16} />
          </button>
          {me.open && (
            <div className="admin-drop__panel" role="menu">
              <Link role="menuitem" to="/account" onClick={() => me.setOpen(false)}><UserIcon size={16} /> My Account</Link>
              <Link role="menuitem" to="/" onClick={() => me.setOpen(false)}><GlobeIcon size={16} /> View website</Link>
              <button type="button" role="menuitem" onClick={logout}><LogOutIcon size={16} /> Log out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
