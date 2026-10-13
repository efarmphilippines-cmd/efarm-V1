import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages, MoreMenu, Initials } from '../components/admin/AdminUi'
import { UserIcon, SearchIcon, DownloadIcon } from '../components/admin/AdminIcons'
import { setAccountStatus, ACCOUNT_LABEL } from '../lib/adminActions'
import { toCsv, downloadText, todayManila, shortDate } from '../lib/adminReports'
import { peso } from '../lib/pricing'

// User (admins only; Figma: efarm_customers_dashboard_new 1): buyer (consumer) accounts.
// Buyers create their own accounts on the Register page. Admins can suspend or reactivate them.
// "Total Spent" counts Completed orders only.
export default function AdminUsers() {
  const { data, reload } = useAdminData()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState(null)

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
  const pager = usePages(rows, 8, [search, status].join('|'))

  async function change(user, next, question) {
    if (question && !window.confirm(question)) return
    setBusyId(user.user_id)
    setNotice(null)
    try {
      await setAccountStatus(user.user_id, next)
      await reload()
      setNotice({ type: 'ok', text: `${user.full_name} is now ${ACCOUNT_LABEL[next].toLowerCase()}.` })
    } catch (error) {
      setNotice({ type: 'error', text: `Could not update ${user.full_name}: ${error.message}` })
    }
    setBusyId(null)
  }

  function exportCsv() {
    const header = ['Name', 'Email', 'Phone', 'Address', 'Orders', 'Total spent (PHP, completed)', 'Status', 'Joined']
    downloadText(`efarm-users-${todayManila()}.csv`, toCsv(header, rows.map((u) => {
      const s = stats(u.user_id)
      return [u.full_name, u.email, u.contact_number ?? '', u.address ?? '', s.orders, s.spent.toFixed(2), ACCOUNT_LABEL[u.account_status], shortDate(u.created_at)]
    })))
  }

  return (
    <div className="admin-page">
      <PageHead title="User" subtitle="Manage buyer (consumer) accounts and information. Buyers sign up on the Register page." />

      <Panel title="User Directory" icon={UserIcon} subtitle="Search, review and manage registered users.">
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <span className="sr-only">Search users</span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user name, email or phone..." />
          </label>
          <label className="admin-input">
            <span className="sr-only">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </label>
          <span className="admin-chip">{buyers.length} total {buyers.length === 1 ? 'user' : 'users'}</span>
          <button type="button" className="admin-btn admin-btn--outline" onClick={exportCsv} disabled={rows.length === 0} aria-label="Export users to CSV">
            <DownloadIcon size={16} />
          </button>
        </div>
        {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

        {rows.length === 0 ? (
          <p className="admin-empty">{buyers.length === 0 ? 'No buyer has registered yet.' : 'No users match these filters.'}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>#</th><th>User</th><th>Email</th><th>Phone</th><th>Orders</th><th>Total Spent</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {pager.shown.map((u, i) => {
                  const s = stats(u.user_id)
                  const active = u.account_status === 'active'
                  const busy = busyId === u.user_id
                  return (
                    <tr key={u.user_id}>
                      <td>{pager.start + i + 1}</td>
                      <td><div className="admin-who"><Initials name={u.full_name} /><div><strong>{u.full_name}</strong><span>Joined {shortDate(u.created_at)}</span></div></div></td>
                      <td>{u.email}</td>
                      <td>{u.contact_number || '—'}</td>
                      <td>{s.orders}</td>
                      <td>{peso(s.spent)}</td>
                      <td><Pill value={u.account_status}>{ACCOUNT_LABEL[u.account_status]}</Pill></td>
                      <td>
                        <div className="admin-row-actions">
                          <button type="button" role="switch" aria-checked={active} className={active ? 'admin-switch is-on' : 'admin-switch'} disabled={busy}
                            aria-label={active ? `Suspend ${u.full_name}` : `Reactivate ${u.full_name}`}
                            onClick={() => (active
                              ? change(u, 'suspended', `Suspend ${u.full_name}? They will not be able to place orders.`)
                              : change(u, 'active', `Reactivate ${u.full_name}?`))}>
                            <span />
                          </button>
                          <MoreMenu label={`Actions for ${u.full_name}`} items={[
                            s.orders > 0 && { label: 'View their orders', onClick: () => navigate(`/admin/orders?q=${encodeURIComponent(u.full_name)}`) },
                            { label: 'Copy email address', onClick: () => copy(u.email, setNotice) },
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
        <Pager pager={pager} noun={rows.length === 1 ? 'user' : 'users'} />
        <p className="admin-note">The switch turns an account on (Active) or off (Suspended). Total Spent counts completed orders only.</p>
      </Panel>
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
