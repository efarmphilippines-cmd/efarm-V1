import { Link, useLocation } from 'react-router'
import { useAuth } from '../context/AuthContext'
import './FarmerPages.css'

// One navigation bar for every farmer page (Dashboard, My Products, Orders, My Profile, Account Settings).
// The active page is marked with aria-current. Notifications live in the bell in the site header.
const LINKS = [
  { to: '/farmer', label: 'Dashboard', icon: 'grid' },
  { to: '/farmer/products', label: 'My Products', icon: 'box' },
  { to: '/farmer/orders', label: 'Orders', icon: 'list' },
  { to: '/farmer/sales', label: 'Sales & Earnings', icon: 'peso' },
  { to: '/farmer/profile', label: 'My Profile', icon: 'user' },
  { to: '/farmer/settings', label: 'Account Settings', icon: 'lock' },
]

export default function FarmerNav() {
  const { pathname } = useLocation()
  const { profile } = useAuth()
  // Not approved yet: only the pages that work before approval, with "Verify account" first
  const links = profile?.user_role === 'farmer' && profile.account_status !== 'active'
    ? [{ to: '/farmer/verify', label: 'Verify Account', icon: 'card' }, ...LINKS.filter((l) => !['/farmer/products', '/farmer/orders', '/farmer/sales'].includes(l.to))]
    : LINKS
  const isActive = (to) => (to === '/farmer' ? pathname === '/farmer' : pathname === to || pathname.startsWith(`${to}/`) || (to === '/farmer/profile' && pathname === '/account'))

  return (
    <nav className="fm-nav" aria-label="Farmer pages">
      <ul className="fm-nav__list">
        {links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className={isActive(link.to) ? 'fm-nav__link is-on' : 'fm-nav__link'} aria-current={isActive(link.to) ? 'page' : undefined}>
              <Icon name={link.icon} />
              <span>{link.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {profile?.account_status === 'active' && (
        <Link to={`/farmers/view?id=${profile.user_id}`} className="fm-nav__public">
          View public profile <span aria-hidden="true">↗</span>
        </Link>
      )}
    </nav>
  )
}

export function Icon({ name, size = 15 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    box: <><path d="M21 8 12 3 3 8v8l9 5 9-5Z" /><path d="m3 8 9 5 9-5M12 13v8" /></>,
    list: <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <path d="M20 6 9 17l-5-5" />,
    done: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
    peso: <><path d="M8 20V4h5a4.5 4.5 0 0 1 0 9H8" /><path d="M5 8h14M5 11h14" /></>,
    x: <path d="M18 6 6 18M6 6l12 12" />,
    plus: <path d="M12 5v14M5 12h14" />,
    leaf: <><path d="M11 20A7 7 0 0 1 4 13c0-6 7-10 16-10 0 9-4 16-10 16" /><path d="M4 21c4-6 8-9 12-11" /></>,
    pin: <><path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11Z" /><circle cx="12" cy="10" r="2.5" /></>,
    sprout: <><path d="M12 21v-9" /><path d="M12 12C12 8 9 5 4 5c0 4 3 7 8 7Z" /><path d="M12 14c0-3 2.5-6 7-6 0 3.5-2.5 6-7 6Z" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
    card: <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}
