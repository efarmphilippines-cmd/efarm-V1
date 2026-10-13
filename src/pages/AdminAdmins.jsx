import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages, MoreMenu, Initials } from '../components/admin/AdminUi'
import { ShieldIcon, SearchIcon, PlusIcon } from '../components/admin/AdminIcons'
import { setAdminRole, ACCOUNT_LABEL } from '../lib/adminActions'
import { checkEmail } from '../lib/validate'
import { shortDate } from '../lib/adminReports'
import { copy } from './AdminUsers'

// Admin (admins only; Figma: efarm_admin_dashboard_new 2): who has admin access.
// Nobody can make THEMSELVES an admin. An existing admin can give admin access to an
// account that already exists (the person registers first), or take it back.
// The database checks this (protect_profile_fields): only admins may change roles,
// and an admin can never remove their own access.
export default function AdminAdmins() {
  const { profile: me } = useAuth()
  const { data, reload } = useAdminData()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  const admins = data.profiles.filter((p) => p.user_role === 'admin')
  const words = search.trim().toLowerCase()
  const rows = admins.filter((a) => !words || [a.full_name, a.email, a.contact_number].some((v) => (v || '').toLowerCase().includes(words)))
  const pager = usePages(rows, 8, search)

  async function addAdmin(event) {
    event.preventDefault()
    const typed = email.trim().toLowerCase()
    const problem = checkEmail(typed)
    if (problem) return setEmailError(problem)
    const person = data.profiles.find((p) => p.email.toLowerCase() === typed)
    if (!person) return setEmailError('No eFarm account uses this email. Ask the person to register first, then try again.')
    if (person.user_role === 'admin') return setEmailError(`${person.full_name} is already an admin.`)
    setEmailError('')
    const warning = person.user_role === 'farmer' ? ' Their farmer account will become an admin account, so they will no longer sell as a farmer.' : ''
    if (!window.confirm(`Give admin access to ${person.full_name} (${person.email})? Admins can approve farmers, suspend accounts and see all orders.${warning}`)) return
    setBusy(true)
    setNotice(null)
    try {
      await setAdminRole(person.user_id, true)
      await reload()
      setNotice({ type: 'ok', text: `${person.full_name} is now an admin. They should log out and log in again.` })
      setEmail('')
      setAdding(false)
    } catch (error) {
      setNotice({ type: 'error', text: `Could not add the admin: ${error.message}` })
    }
    setBusy(false)
  }

  async function removeAdmin(person) {
    if (!window.confirm(`Remove admin access from ${person.full_name}? Their account will become a buyer account.`)) return
    setBusy(true)
    setNotice(null)
    try {
      await setAdminRole(person.user_id, false)
      await reload()
      setNotice({ type: 'ok', text: `${person.full_name} is no longer an admin.` })
    } catch (error) {
      setNotice({ type: 'error', text: `Could not remove admin access: ${error.message}` })
    }
    setBusy(false)
  }

  return (
    <div className="admin-page">
      <PageHead title="Admin" subtitle="Manage admin accounts and information.">
        <button type="button" className="admin-btn admin-btn--green" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          <PlusIcon size={16} /> Add Admin
        </button>
      </PageHead>

      {adding && (
        <Panel title="Add an admin" subtitle="The person must already have an eFarm account. Enter the email they registered with.">
          <form className="admin-add" onSubmit={addAdmin} noValidate>
            <label htmlFor="admin-email">Email of the existing account</label>
            <div className="admin-add__row">
              <input id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(emailError)}
                placeholder="name@example.com" autoComplete="off" />
              <button type="submit" className="admin-btn admin-btn--green" disabled={busy}>{busy ? 'Saving…' : 'Give admin access'}</button>
              <button type="button" className="admin-btn admin-btn--outline" onClick={() => { setAdding(false); setEmailError('') }}>Cancel</button>
            </div>
            {emailError && <p className="admin-field-error">{emailError}</p>}
          </form>
        </Panel>
      )}
      {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

      <Panel title="Admin Directory" icon={ShieldIcon} subtitle="Search, review and manage registered admins.">
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <span className="sr-only">Search admins</span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search admin name, email or phone..." />
          </label>
          <span className="admin-chip">{admins.length} total {admins.length === 1 ? 'admin' : 'admins'}</span>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>#</th><th>Admin</th><th>Email</th><th>Phone</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {pager.shown.map((a, i) => (
                <tr key={a.user_id}>
                  <td>{pager.start + i + 1}</td>
                  <td><div className="admin-who"><Initials name={a.full_name} /><div><strong>{a.full_name}{a.user_id === me.user_id ? ' (you)' : ''}</strong><span>Since {shortDate(a.created_at)}</span></div></div></td>
                  <td>{a.email}</td>
                  <td>{a.contact_number || '—'}</td>
                  <td><Pill value={a.account_status}>{ACCOUNT_LABEL[a.account_status]}</Pill></td>
                  <td>
                    <MoreMenu label={`Actions for ${a.full_name}`} items={[
                      { label: 'Copy email address', onClick: () => copy(a.email, setNotice) },
                      a.user_id !== me.user_id && { label: 'Remove admin access', disabled: busy, onClick: () => removeAdmin(a) },
                    ]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager pager={pager} noun={rows.length === 1 ? 'admin' : 'admins'} />
        <p className="admin-note">You cannot remove your own admin access. This keeps at least one admin on eFarm.</p>
      </Panel>
    </div>
  )
}
