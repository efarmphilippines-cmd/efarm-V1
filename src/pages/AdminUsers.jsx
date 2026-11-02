import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import AccountActions from '../components/admin/AccountActions'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages, MoreMenu, Initials } from '../components/admin/AdminUi'
import { UsersIcon, SearchIcon, DownloadIcon } from '../components/admin/AdminIcons'
import { ACCOUNT_LABEL } from '../lib/adminActions'
import { toCsv, downloadText, todayManila, shortDate } from '../lib/adminReports'
import { peso } from '../lib/pricing'

// Consumer Management (admins only): buyer (consumer) accounts. Buyers sign up on the Register page.
// Admins open an account for its details, and deactivate, reactivate or delete it
// (AccountActions → database functions in SQL 10). "Total Spent" counts Completed orders only.
export default function AdminUsers() {
  const { data, reload } = useAdminData()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [notice, setNotice] = useState(params.get('notice') ? { type: 'ok', text: params.get('notice') } : null)
  const [acting, setActing] = useState(null)

  const { profiles, orders } = data
  const buyers = profiles.filter((p) => p.user_role === 'buyer')
  const stats = (id) => {
    const mine = orders.filter((o) => o.buyer_id === id)
    return {
      orders: mine.length,
      spent: mine.filter((o) => o.order_status === 'Completed').reduce((s, o) => s + Number(o.total_amount), 0),
    }
  }
  const words = search.trim().toLowerCase()
  const rows = buyers.filter((u) =>
    (status === 'all' || u.account_status === status) &&
    (!words || [u.full_name, u.email, u.contact_number].some((v) => (v || '').toLowerCase().includes(words))))
    .sort(sort === 'oldest' ? (a, b) => new Date(a.created_at) - new Date(b.created_at) : sort === 'name' ? (a, b) => a.full_name.localeCompare(b.full_name) : (a, b) => new Date(b.created_at) - new Date(a.created_at))
  const pager = usePages(rows, 8, [search, status, sort].join('|'))

  function exportCsv() {
    const header = ['Name', 'Email', 'Phone', 'Address', 'Orders', 'Total spent (PHP, completed)', 'Status', 'Registered']
    downloadText(`efarm-users-${todayManila()}.csv`, toCsv(header, rows.map((u) => {
      const s = stats(u.user_id)
      return [u.full_name, u.email, u.contact_number ?? '', u.address ?? '', s.orders, s.spent.toFixed(2), ACCOUNT_LABEL[u.account_status], shortDate(u.created_at)]
    })))
  }

  return (
    <div className="admin-page">
      <PageHead title="Consumer Management" subtitle="Registered consumer (buyer) accounts. Consumers sign up on the Register page." />

      <Panel title="Consumer Directory" icon={UsersIcon} subtitle="Search, review and manage consumer accounts.">
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <span className="sr-only">Search users</span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email or phone..." aria-label="Search consumers" />
          </label>
          <label className="admin-input">
            <span className="sr-only">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="suspended">Deactivated</option>
              <option value="deleted">Deleted</option>
            </select>
          </label>
          <label className="admin-input">
            <span className="sr-only">Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort consumers">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
          <span className="admin-chip">{buyers.length} total</span>
          <button type="button" className="admin-btn admin-btn--outline" onClick={exportCsv} disabled={rows.length === 0} aria-label="Export users to CSV">
            <DownloadIcon size={16} />
          </button>
        </div>
        {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

        {rows.length === 0 ? (
          <p className="admin-empty">{buyers.length === 0 ? 'No consumer has registered yet.' : 'No consumers match these filters.'}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Consumer</th><th>Contact</th><th>Registered</th><th>Orders</th><th>Total Spent</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {pager.shown.map((u) => {
                  const s = stats(u.user_id)
                  return (
                    <tr key={u.user_id}>
                      <td><Link to={`/admin/accounts/view?id=${u.user_id}&role=buyer`} className="admin-who"><Initials name={u.full_name} /><div><strong>{u.full_name}</strong></div></Link></td>
                      <td className="admin-cell-email">{u.account_status === 'deleted' ? '—' : u.email}<span className="admin-cell-sub admin-muted">{u.contact_number || 'No phone'}</span></td>
                      <td>{shortDate(u.created_at)}</td>
                      <td>{s.orders}</td>
                      <td>{peso(s.spent)}</td>
                      <td><Pill value={u.account_status}>{ACCOUNT_LABEL[u.account_status]}</Pill></td>
                      <td>
                        <div className="admin-row-actions">
                          <Link to={`/admin/accounts/view?id=${u.user_id}&role=buyer`} className="admin-btn admin-btn--outline admin-btn--small">View</Link>
                          <MoreMenu label={`Actions for ${u.full_name}`} items={[
                            s.orders > 0 && { label: 'View their orders', onClick: () => navigate(`/admin/orders?q=${encodeURIComponent(u.full_name)}`) },
                            u.account_status !== 'deleted' && { label: 'Copy email address', onClick: () => copy(u.email, setNotice) },
                            u.account_status === 'active' && { label: 'Deactivate account…', onClick: () => setActing({ person: u, action: 'deactivate' }) },
                            u.account_status === 'suspended' && { label: 'Reactivate account…', onClick: () => setActing({ person: u, action: 'reactivate' }) },
                            u.account_status !== 'deleted' && { label: 'Delete account…', danger: true, onClick: () => setActing({ person: u, action: 'delete' }) },
                          ]} />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun={rows.length === 1 ? 'consumer' : 'consumers'} />
        <p className="admin-note">Deactivated accounts cannot sign in; their orders are kept. Total Spent counts completed orders only.</p>
      </Panel>

      <AccountActions person={acting?.person} action={acting?.action} data={data} onClose={() => setActing(null)}
        onDone={async (message) => { setActing(null); setNotice({ type: 'ok', text: message }); await reload().catch(() => {}) }} />
    </div>
  )
}

export async function copy(text, setNotice) {
  try {
    await navigator.clipboard.writeText(text)
    setNotice({ type: 'ok', text: `Copied ${text}` })
  } catch {
    setNotice({ type: 'error', text: `Could not copy. The email is ${text}` })
  }
}
