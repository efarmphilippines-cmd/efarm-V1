import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { ROLE_LABEL, STATUS_LABEL } from './Account'
import './Dashboard.css'

// Admin Dashboard (admins only). Phase 6: farmer approvals and user accounts.
// Every number and row comes from the database. The database itself checks that
// only an admin can change roles or status, even if someone edits this page.
const FILTERS = [
  { value: 'all', label: 'All users' },
  { value: 'buyer', label: 'Buyers' },
  { value: 'farmer', label: 'Farmers' },
  { value: 'admin', label: 'Admins' },
]

export default function AdminDashboard() {
  const { profile: me } = useAuth()
  const [users, setUsers] = useState([])
  const [loadError, setLoadError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [filter, setFilter] = useState('all')
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('user_id, full_name, email, user_role, account_status, contact_number, farm_name, farm_location, created_at')
      .order('created_at', { ascending: false })
    if (error) setLoadError(error.message)
    else {
      setUsers(data)
      setLoadError('')
    }
    setLoaded(true)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function setStatus(user, status, question) {
    if (question && !window.confirm(question)) return
    setBusyId(user.user_id)
    setNotice(null)
    const { error } = await supabase.from('profiles').update({ account_status: status }).eq('user_id', user.user_id)
    setBusyId(null)
    if (error) {
      setNotice({ type: 'error', text: `Could not update ${user.full_name}: ${error.message}` })
      return
    }
    setNotice({ type: 'ok', text: `${user.full_name} is now ${STATUS_LABEL[status].toLowerCase()}.` })
    load()
  }

  const pending = users.filter((u) => u.user_role === 'farmer' && u.account_status === 'pending')
  const shown = filter === 'all' ? users : users.filter((u) => u.user_role === filter)
  const count = (role) => users.filter((u) => u.user_role === role).length

  return (
    <section className="dash container">
      <h1 className="dash__title">Admin Dashboard</h1>
      <p className="dash__hello">Hello, {me.full_name}. All numbers below come live from the database.</p>

      {loadError && <p className="dash-notice dash-notice--error">Could not load users: {loadError}</p>}

      <ul className="dash-stats">
        <li><span>{loaded ? count('buyer') : '…'}</span>Buyers</li>
        <li><span>{loaded ? count('farmer') : '…'}</span>Farmers</li>
        <li><span>{loaded ? pending.length : '…'}</span>Waiting for approval</li>
        <li><span>{loaded ? count('admin') : '…'}</span>Admins</li>
      </ul>

      <div className="dash-links">
        <Link to="/admin/prices" className="btn btn--green">Market prices</Link>
      </div>

      {notice && <p className={`dash-notice dash-notice--${notice.type}`} role="status">{notice.text}</p>}

      <div className="dash-card">
        <h2>Farmer applications</h2>
        {loaded && pending.length === 0 ? (
          <p className="dash-empty">No farmer is waiting for approval.</p>
        ) : (
          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr><th>Name</th><th>Shop / farm</th><th>Email</th><th>Contact</th><th>Registered</th><th>Action</th></tr>
              </thead>
              <tbody>
                {pending.map((u) => (
                  <tr key={u.user_id}>
                    <td>{u.full_name}</td>
                    <td>{u.farm_name || '—'}</td>
                    <td>{u.email}</td>
                    <td>{u.contact_number || '—'}</td>
                    <td>{formatDate(u.created_at)}</td>
                    <td className="dash-actions">
                      <button type="button" className="btn btn--green btn--small" disabled={busyId === u.user_id}
                        onClick={() => setStatus(u, 'active')}>Approve</button>
                      <button type="button" className="btn btn--white btn--small" disabled={busyId === u.user_id}
                        onClick={() => setStatus(u, 'rejected', `Reject ${u.full_name}'s farmer application?`)}>Reject</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="dash-card">
        <div className="dash-card__head">
          <h2>User accounts</h2>
          <label className="dash-filter">
            Show
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </label>
        </div>
        {loaded && shown.length === 0 ? (
          <p className="dash-empty">No accounts to show.</p>
        ) : (
          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Type</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {shown.map((u) => (
                  <tr key={u.user_id}>
                    <td>{u.full_name}{u.user_id === me.user_id ? ' (you)' : ''}</td>
                    <td>{u.email}</td>
                    <td>{ROLE_LABEL[u.user_role]}</td>
                    <td><span className={`status status--${u.account_status}`}>{STATUS_LABEL[u.account_status]}</span></td>
                    <td className="dash-actions">
                      {u.user_role === 'admin' ? (
                        <span className="dash-muted">—</span>
                      ) : u.account_status === 'active' ? (
                        <button type="button" className="btn btn--white btn--small" disabled={busyId === u.user_id}
                          onClick={() => setStatus(u, 'suspended', `Suspend ${u.full_name}? They will not be able to log in.`)}>Suspend</button>
                      ) : u.account_status === 'pending' ? (
                        <span className="dash-muted">See applications</span>
                      ) : (
                        <button type="button" className="btn btn--green btn--small" disabled={busyId === u.user_id}
                          onClick={() => setStatus(u, 'active')}>Reactivate</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="dash-help">
          To make someone an admin (for example, Authorized Personnel), ask your group to run the admin SQL in Supabase.
          Admin accounts are never created from the Register page.
        </p>
      </div>
    </section>
  )
}

function formatDate(value) {
  return new Date(value).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
}
