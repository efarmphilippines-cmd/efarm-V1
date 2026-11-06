import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages } from '../components/admin/AdminUi'
import { ShieldIcon, SearchIcon, CardIcon } from '../components/admin/AdminIcons'
import FarmerAvatar from '../components/FarmerAvatar'
import ConfirmDialog from '../components/ConfirmDialog'
import { formatDateTime } from '../lib/orders'
import { shortDate } from '../lib/adminReports'
import { verificationState, VERIFY_LABEL, adminOpenId, reviewFarmer, checkRejectReason } from '../lib/verification'

// Farmer Verification (admins) — /admin/verification
// Applications from new farmers: their details and their valid ID (private; every view is logged).
// Approve, or reject with a reason the farmer will see. The database checks everything again.
const TABS = [
  { key: 'review', label: 'To review', test: (f) => verificationState(f) === 'pending' },
  { key: 'needs_id', label: 'Waiting for ID', test: (f) => verificationState(f) === 'needs_id' },
  { key: 'rejected', label: 'Rejected', test: (f) => verificationState(f) === 'rejected' },
  { key: 'approved', label: 'Approved', test: (f) => verificationState(f) === 'approved' && f.reviewed_at },
]
const PILL_FOR = { pending: 'pending', needs_id: 'pending', rejected: 'rejected', approved: 'active' }

export default function AdminVerification() {
  const { data, reload } = useAdminData()
  const [params, setParams] = useSearchParams()
  const openId = params.get('open')
  const [tab, setTab] = useState(TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'review')
  const [search, setSearch] = useState('')
  // (kept in the address so it survives the data reload after a decision)
  const notice = params.get('notice') ? { type: 'ok', text: params.get('notice') } : null

  const farmers = data.profiles.filter((p) => p.user_role === 'farmer')
  const current = TABS.find((t) => t.key === tab)
  const words = search.trim().toLowerCase()
  const rows = farmers
    .filter(current.test)
    .filter((f) => !words || [f.full_name, f.farm_name, f.email, f.contact_number, f.farm_location].some((v) => (v || '').toLowerCase().includes(words)))
    .sort((a, b) => new Date(b.id_submitted_at || b.reviewed_at || b.created_at) - new Date(a.id_submitted_at || a.reviewed_at || a.created_at))
  const pager = usePages(rows, 10, [tab, search].join('|'))
  const opened = openId ? farmers.find((f) => f.user_id === openId) : null

  return (
    <div className="admin-page">
      <PageHead title="Farmer Verification" subtitle="Check each new farmer's details and valid ID before they can sell on eFarm." />
      {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

      {opened && (
        <Review farmer={opened} onClose={() => setParams(new URLSearchParams({ tab }))} onDone={async (text) => { setParams(new URLSearchParams({ tab, notice: text })); await reload().catch(() => {}) }} />
      )}

      <Panel title="Applications" icon={ShieldIcon}>
        <div className="admin-tabs" role="tablist" aria-label="Application status">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.key)}>
              {t.label} ({farmers.filter(t.test).length})
            </button>
          ))}
        </div>
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, farm, email or phone..." aria-label="Search applications" />
          </label>
        </div>
        {rows.length === 0 ? (
          <p className="admin-empty">{tab === 'review' ? 'No applications are waiting for review.' : 'Nothing here.'}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Farmer</th><th>Contact</th><th>Location</th><th>Registered</th><th>{tab === 'approved' || tab === 'rejected' ? 'Reviewed' : 'ID sent'}</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {pager.shown.map((f) => {
                  const state = verificationState(f)
                  return (
                    <tr key={f.user_id}>
                      <td>
                        <span className="admin-who">
                          <FarmerAvatar farmer={f} className="admin-avatar" />
                          <span><strong>{f.full_name}</strong><span>{f.farm_name || '—'}</span></span>
                        </span>
                      </td>
                      <td className="admin-cell-email">{f.email}<span className="admin-cell-sub admin-muted">{f.contact_number || 'No phone'}</span></td>
                      <td className="admin-cell-loc">{[f.farm_barangay, f.farm_city].filter(Boolean).join(', ') || f.farm_location || '—'}</td>
                      <td>{shortDate(f.created_at)}</td>
                      <td>{(tab === 'approved' || tab === 'rejected') ? (f.reviewed_at ? shortDate(f.reviewed_at) : '—') : (f.id_submitted_at ? shortDate(f.id_submitted_at) : <span className="admin-muted">Not yet</span>)}</td>
                      <td><Pill value={PILL_FOR[state]}>{VERIFY_LABEL[state]}</Pill></td>
                      <td>
                        <button type="button" className={state === 'pending' ? 'admin-btn admin-btn--green admin-btn--small' : 'admin-btn admin-btn--outline admin-btn--small'}
                          onClick={() => { setParams(new URLSearchParams({ tab, open: f.user_id })); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>
                          {state === 'pending' ? 'Review' : 'View'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="applications" />
        <p className="admin-note">IDs are private: they open through a 5-minute link, and every view is recorded in the activity log. Only approve a farmer after checking that the name on the ID matches the account.</p>
      </Panel>
    </div>
  )
}

function Review({ farmer, onClose, onDone }) {
  const state = verificationState(farmer)
  const [view, setView] = useState({ state: 'closed', url: '' })
  const [asking, setAsking] = useState(null) // 'approve' | 'reject'
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isPdf = farmer.id_document_type === 'application/pdf'

  useEffect(() => {
    setView({ state: 'closed', url: '' })
  }, [farmer.user_id, farmer.id_document_path])

  async function openId() {
    setView({ state: 'loading', url: '' })
    try {
      const url = await adminOpenId(farmer)
      setView({ state: 'ready', url })
      if (isPdf) window.open(url, '_blank', 'noopener')
    } catch (err) {
      setView({ state: 'error', url: '', message: err.message })
    }
  }

  async function confirm() {
    if (asking === 'reject') {
      const problem = checkRejectReason(reason)
      setReasonError(problem)
      if (problem) return
    }
    setBusy(true)
    setError('')
    try {
      await reviewFarmer(farmer.user_id, asking === 'approve', reason)
      setBusy(false)
      setAsking(null)
      onDone(asking === 'approve'
        ? `${farmer.full_name} was approved and notified. They can now add products and receive orders.`
        : `${farmer.full_name}'s application was rejected. They were notified with the reason and can send a new ID.`)
    } catch (err) {
      setBusy(false)
      setError(err.message)
    }
  }

  return (
    <section className="admin-panel av-review" aria-labelledby="av-review-title">
      <div className="av-review__head">
        <div className="admin-who">
          <FarmerAvatar farmer={farmer} className="admin-avatar" />
          <span><strong id="av-review-title">{farmer.full_name}</strong><span>{farmer.farm_name || 'No farm name'}</span></span>
        </div>
        <button type="button" className="admin-link" onClick={onClose}>Close ×</button>
      </div>
      <div className="av-review__grid">
        <dl className="av-facts">
          <div><dt>Status</dt><dd><Pill value={PILL_FOR[state]}>{VERIFY_LABEL[state]}</Pill></dd></div>
          <div><dt>Email</dt><dd>{farmer.email}</dd></div>
          <div><dt>Contact number</dt><dd>{farmer.contact_number || '—'}</dd></div>
          <div><dt>Farm location</dt><dd>{[farmer.farm_barangay, farmer.farm_city, farmer.farm_province].filter(Boolean).join(', ') || farmer.farm_location || '—'}</dd></div>
          <div><dt>Years farming</dt><dd>{farmer.years_farming ?? '—'}</dd></div>
          <div><dt>Registered</dt><dd>{formatDateTime(farmer.created_at)}</dd></div>
          <div><dt>ID sent</dt><dd>{farmer.id_submitted_at ? formatDateTime(farmer.id_submitted_at) : 'Not yet'}</dd></div>
          {farmer.verification_note && <div><dt>Last rejection</dt><dd>{farmer.verification_note}</dd></div>}
          {farmer.reviewed_at && <div><dt>Last reviewed</dt><dd>{formatDateTime(farmer.reviewed_at)}</dd></div>}
        </dl>
        <div className="av-id">
          <p className="av-id__title"><CardIcon size={16} /> Valid ID</p>
          {!farmer.id_document_path ? (
            <p className="admin-muted">The farmer has not uploaded an ID yet. They see a reminder on their dashboard.</p>
          ) : view.state === 'ready' && !isPdf ? (
            <a href={view.url} target="_blank" rel="noreferrer" className="av-id__img"><img src={view.url} alt={`Valid ID of ${farmer.full_name}`} /></a>
          ) : (
            <>
              <button type="button" className="admin-btn admin-btn--outline" onClick={openId} disabled={view.state === 'loading'}>
                {view.state === 'loading' ? 'Opening…' : isPdf ? 'Open ID (PDF) ↗' : 'Show ID'}
              </button>
              {view.state === 'ready' && isPdf && <a href={view.url} target="_blank" rel="noreferrer" className="admin-link">Open the PDF again ↗</a>}
              {view.state === 'error' && <p className="admin-danger-text">Could not open the ID: {view.message}</p>}
              <p className="admin-muted av-id__note">Opening the ID is recorded in the activity log.</p>
            </>
          )}
        </div>
      </div>
      {(state === 'pending' || state === 'rejected') && (
        <div className="av-review__actions">
          <button type="button" className="admin-btn admin-btn--outline" onClick={() => { setReason(''); setReasonError(''); setError(''); setAsking('reject') }} disabled={state === 'rejected'}>Reject…</button>
          <button type="button" className="admin-btn admin-btn--green" onClick={() => { setError(''); setAsking('approve') }} disabled={!farmer.id_document_path}>Approve farmer</button>
        </div>
      )}
      {state === 'needs_id' && <p className="admin-note">Approve becomes available after the farmer uploads a valid ID.</p>}
      {state === 'approved' && <p className="admin-note">Approved. <Link to={`/admin/accounts/view?id=${farmer.user_id}&role=farmer`} className="admin-link">Open account</Link></p>}

      <ConfirmDialog open={Boolean(asking)} busy={busy} error={error}
        tone={asking === 'reject' ? 'danger' : undefined}
        title={asking === 'approve' ? `Approve ${farmer.full_name}?` : `Reject ${farmer.full_name}'s application?`}
        text={asking === 'approve'
          ? 'Only approve if the name and photo on the valid ID match this farmer. They will be able to list products and receive orders.'
          : 'The farmer will see your reason and can upload a new ID. Their account stays unable to sell.'}
        confirmLabel={asking === 'approve' ? 'Yes, approve' : 'Reject application'} busyLabel="Saving…"
        onConfirm={confirm} onCancel={() => !busy && setAsking(null)}>
        {asking === 'reject' && (
          <div className="cf-field fo-reason">
            <label htmlFor="av-reason">Reason for the farmer</label>
            <textarea id="av-reason" rows={3} maxLength={300} value={reason} placeholder="e.g. The ID photo is blurry. Please upload a clear photo where the name can be read."
              onChange={(e) => { setReason(e.target.value); setReasonError('') }} aria-invalid={Boolean(reasonError)} />
            {reasonError && <p className="cf-error">{reasonError}</p>}
          </div>
        )}
      </ConfirmDialog>
    </section>
  )
}
