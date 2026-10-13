import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages, MoreMenu } from '../components/admin/AdminUi'
import { TractorIcon, SearchIcon, DownloadIcon } from '../components/admin/AdminIcons'
import FarmerAvatar from '../components/FarmerAvatar'
import { setAccountStatus, ACCOUNT_LABEL } from '../lib/adminActions'
import { toCsv, downloadText, todayManila, shortDate } from '../lib/adminReports'

// Farmers (admins only; Figma: efarm_farmers_dashboard_new 1).
// Approve or reject new farmer accounts, suspend or reactivate farmers.
// Farmers create their own accounts on the Register page; admins approve them here.
export default function AdminFarmers() {
  const { data, reload } = useAdminData()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('all')
  const [status, setStatus] = useState(ACCOUNT_LABEL[params.get('status')] ? params.get('status') : 'all')
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState(null)

  const { profiles, products } = data
  const farmers = profiles.filter((p) => p.user_role === 'farmer')
  const locations = [...new Set(farmers.map((f) => (f.farm_location || '').trim()).filter(Boolean))].sort()
  const productCount = (id) => products.filter((p) => p.user_id === id).length
  const words = search.trim().toLowerCase()
  const rows = farmers
    .filter((f) =>
      (location === 'all' || (f.farm_location || '').trim() === location) &&
      (status === 'all' || f.account_status === status) &&
      (!words || [f.full_name, f.farm_name, f.farm_location, f.contact_number, f.email].some((v) => (v || '').toLowerCase().includes(words))))
    // waiting applications first, then by name
    .sort((a, b) => (a.account_status === 'pending' ? 0 : 1) - (b.account_status === 'pending' ? 0 : 1) || a.full_name.localeCompare(b.full_name))
  const pager = usePages(rows, 8, [search, location, status].join('|'))
  const waiting = farmers.filter((f) => f.account_status === 'pending').length

  async function change(farmer, next, question) {
    if (question && !window.confirm(question)) return
    setBusyId(farmer.user_id)
    setNotice(null)
    try {
      await setAccountStatus(farmer.user_id, next)
      await reload()
      setNotice({ type: 'ok', text: `${farmer.full_name} is now ${ACCOUNT_LABEL[next].toLowerCase()}.` })
    } catch (error) {
      setNotice({ type: 'error', text: `Could not update ${farmer.full_name}: ${error.message}` })
    }
    setBusyId(null)
  }

  function exportCsv() {
    const header = ['Name', 'Shop / farm', 'Location', 'Contact', 'Email', 'Years farming', 'Products', 'Status', 'Registered']
    downloadText(`efarm-farmers-${todayManila()}.csv`, toCsv(header, rows.map((f) => [
      f.full_name, f.farm_name ?? '', f.farm_location ?? '', f.contact_number ?? '', f.email,
      f.years_farming ?? '', productCount(f.user_id), ACCOUNT_LABEL[f.account_status], shortDate(f.created_at),
    ])))
  }

  return (
    <div className="admin-page">
      <PageHead title="Farmers" subtitle="Manage registered farmers, their locations, products, and account status." />

      {waiting > 0 && status !== 'pending' && (
        <div className="admin-alert" role="status">
          <span><strong>{waiting}</strong> farmer {waiting === 1 ? 'application is' : 'applications are'} waiting for approval.</span>
          <button type="button" className="admin-btn admin-btn--green" onClick={() => setStatus('pending')}>Review now</button>
        </div>
      )}

      <div className="admin-filters admin-filters--bar">
        <label className="admin-input admin-input--grow">
          <SearchIcon size={16} />
          <span className="sr-only">Search farmers</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search farmer name, location, contact..." />
        </label>
        <label className="admin-input">
          <span className="sr-only">Location</span>
          <select value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="all">All Locations</option>
            {locations.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label className="admin-input">
          <span className="sr-only">Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All Status</option>
            {Object.entries(ACCOUNT_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button type="button" className="admin-btn admin-btn--outline" onClick={exportCsv} disabled={rows.length === 0}>
          <DownloadIcon size={16} /> Export
        </button>
      </div>
      {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

      <Panel title="Farmer Directory" icon={TractorIcon}
        subtitle={`${farmers.length} ${farmers.length === 1 ? 'farmer' : 'farmers'} registered in eFarm`}>
        {rows.length === 0 ? (
          <p className="admin-empty">{farmers.length === 0 ? 'No farmer has registered yet.' : 'No farmers match these filters.'}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>#</th><th>Farmer</th><th>Location</th><th>Products</th><th>Contact</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {pager.shown.map((f, i) => {
                  const busy = busyId === f.user_id
                  const count = productCount(f.user_id)
                  return (
                    <tr key={f.user_id}>
                      <td>{pager.start + i + 1}</td>
                      <td>
                        <div className="admin-who">
                          <FarmerAvatar farmer={f} className="admin-avatar" />
                          <div><strong>{f.full_name}</strong><span>{f.farm_name || f.email}</span></div>
                        </div>
                      </td>
                      <td>{f.farm_location || '—'}</td>
                      <td><span className="admin-count">{count} {count === 1 ? 'product' : 'products'}</span></td>
                      <td>{f.contact_number || '—'}</td>
                      <td><Pill value={f.account_status}>{ACCOUNT_LABEL[f.account_status]}</Pill></td>
                      <td>
                        <div className="admin-row-actions">
                          {f.account_status === 'pending' && (
                            <>
                              <button type="button" className="admin-btn admin-btn--green admin-btn--small" disabled={busy} onClick={() => change(f, 'active')}>Approve</button>
                              <button type="button" className="admin-btn admin-btn--outline admin-btn--small" disabled={busy}
                                onClick={() => change(f, 'rejected', `Reject ${f.full_name}'s farmer application?`)}>Reject</button>
                            </>
                          )}
                          <MoreMenu label={`Actions for ${f.full_name}`} items={[
                            f.account_status === 'active' && { label: 'View on Farmers page', onClick: () => navigate('/farmers') },
                            f.account_status === 'active' && { label: 'Add product for this farmer', onClick: () => navigate(`/admin/products?add=${f.user_id}`) },
                            count > 0 && { label: 'See their products', onClick: () => navigate(`/admin/products?q=${encodeURIComponent(f.full_name)}`) },
                            f.account_status === 'active' && { label: 'Suspend account', disabled: busy, onClick: () => change(f, 'suspended', `Suspend ${f.full_name}? They will not be able to sell, and their products will be hidden from buyers.`) },
                            (f.account_status === 'suspended' || f.account_status === 'rejected') && { label: f.account_status === 'rejected' ? 'Approve after all' : 'Reactivate account', disabled: busy, onClick: () => change(f, 'active') },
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
        <Pager pager={pager} noun="farmers" />
      </Panel>
    </div>
  )
}
