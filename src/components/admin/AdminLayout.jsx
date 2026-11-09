import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../context/AuthContext'
import { fetchAdminData } from '../../lib/adminReports'
import FarmerAvatar from '../FarmerAvatar'
import NotificationBell from '../NotificationBell'
import {
  HomeIcon, BellIcon, MailIcon, AlertIcon, PesoIcon, CartIcon, LeafIcon, TractorIcon, UserIcon, BoxIcon, ChartIcon, ShieldIcon, TagIcon,
  SearchIcon, ChevronDown, GlobeIcon, LogOutIcon, MenuIcon, CardIcon, LockIcon, UsersIcon, StarIcon, RefundIcon } from './AdminIcons'
import './Admin.css'
import './AdminTheme.css'
import '../NotificationBell.css'

// Admin panel frame: top bar (search, notifications, the admin's name) and the grouped left menu.
// v23: same look as the rest of eFarm (sage canvas, farm pattern, translucent cream frames) — AdminTheme.css.
// It loads the admin data ONCE; every admin page reads it with useAdminData().
// The database (RLS) only gives these rows to admins.

// Grouped menu (v23). Every existing page is still here; Payments, My Profile and Account Settings are new.
const MENU = [
  { group: 'Overview', items: [
    { to: '/admin', label: 'Dashboard', icon: HomeIcon, end: true },
    { to: '/admin/notifications', label: 'Notifications', icon: BellIcon },
    { to: '/admin/emails', label: 'Order Emails', icon: MailIcon },
  ] },
  { group: 'Accounts', items: [
    { to: '/admin/farmers', label: 'Farmers', icon: TractorIcon, also: ['/admin/accounts/view?role=farmer'] },
    { to: '/admin/verification', label: 'Farmer Verification', icon: ShieldIcon },
    { to: '/admin/users', label: 'Consumers', icon: UsersIcon, also: ['/admin/accounts/view?role=buyer'] },
    { to: '/admin/admins', label: 'Admins', icon: ShieldIcon },
  ] },
  { group: 'Marketplace', items: [
    { to: '/admin/products', label: 'Products', icon: LeafIcon },
    { to: '/admin/inventory', label: 'Inventory', icon: BoxIcon },
    { to: '/admin/orders', label: 'Orders', icon: CartIcon },
    { to: '/admin/payments', label: 'Payments', icon: CardIcon },
    { to: '/admin/refunds', label: 'Refund Requests', icon: RefundIcon },
    { to: '/admin/prices', label: 'Market Prices', icon: TagIcon },
  ] },
  { group: 'Insights', items: [
    { to: '/admin/reports', label: 'Reports', icon: ChartIcon },
    { to: '/admin/farmer-sales', label: 'Farmer Sales', icon: PesoIcon },
    { to: '/admin/feedback', label: 'Feedback & Reports', icon: AlertIcon },
    { to: '/admin/reviews', label: 'Reviews', icon: StarIcon },
  ] },
  { group: 'My account', items: [
    { to: '/admin/profile', label: 'My Profile', icon: UserIcon },
    { to: '/admin/settings', label: 'Account Settings', icon: LockIcon },
  ] },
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
            {MENU.map(({ group, items }) => (
              <div key={group} className="admin-side__group">
                <p className="admin-side__label">{group}</p>
                <ul>
                  {items.map(({ to, label, icon: Icon, end }) => {
                    // the account details page belongs to Farmers or Consumers
                    const viewing = pathname === '/admin/accounts/view' && ((to === '/admin/farmers' && search.includes('role=farmer')) || (to === '/admin/users' && search.includes('role=buyer')))
                    return (
                      <li key={to}>
                        <NavLink to={to} end={end} aria-current={viewing ? 'page' : undefined}
                          className={({ isActive }) => (isActive || viewing ? 'admin-side__link is-active' : 'admin-side__link')}>
                          <Icon size={17} />
                          {label}
                        </NavLink>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </aside>
        <main className="admin-main ag-pattern" id="admin-main">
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
  const me = useDropdown()

  // applications with a valid ID sent and waiting for an admin (SQL 13)
  const pendingFarmers = data ? data.profiles.filter((p) => p.user_role === 'farmer' && p.account_status === 'pending' && p.id_submitted_at).length : 0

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
        {pendingFarmers > 0 && (
          <Link to="/admin/verification" className="admin-top__waiting" title="Farmer applications waiting for verification">
            {pendingFarmers} to verify
          </Link>
        )}
        <NotificationBell variant="admin" />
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
              <Link role="menuitem" to="/admin/profile" onClick={() => me.setOpen(false)}><UserIcon size={16} /> My Profile</Link>
              <Link role="menuitem" to="/admin/settings" onClick={() => me.setOpen(false)}><LockIcon size={16} /> Account Settings</Link>
              <Link role="menuitem" to="/" onClick={() => me.setOpen(false)}><GlobeIcon size={16} /> View website</Link>
              <button type="button" role="menuitem" onClick={logout}><LogOutIcon size={16} /> Log out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
