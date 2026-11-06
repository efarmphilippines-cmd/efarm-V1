import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pager, usePages } from '../components/admin/AdminUi'
import { AlertIcon, SearchIcon } from '../components/admin/AdminIcons'
import { orderNumber, formatDateTime } from '../lib/orders'
import { CATEGORIES, CATEGORY_LABEL, REPORT_STATUSES, fetchReports, updateReport, fetchNotes, addNote, photoLink } from '../lib/reports'

// Feedback & Reports (admins) — /admin/feedback
// Everything buyers sent: feedback, order / payment / product / farmer problems.
// Set the status, reply to the buyer (they see it and are notified) and keep internal notes (buyers never see them).
const PILL = { Pending: 'orange', 'Under Review': 'yellow', Resolved: 'green', Rejected: 'red' }

export default function AdminFeedback() {
  const { data } = useAdminData()
  const [params, setParams] = useSearchParams()
  const [reports, setReports] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(['open', ...REPORT_STATUSES, 'all'].includes(params.get('tab')) ? params.get('tab') : 'open')
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const openId = Number(params.get('open')) || null
  const notice = params.get('notice')

  const load = useCallback(() => fetchReports().then(setReports).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const people = data.people || {}
  const nameOf = (id) => people[id]?.full_name || data.profiles.find((p) => p.user_id === id)?.full_name || '—'
  const farmOf = (id) => { const f = people[id] || data.profiles.find((p) => p.user_id === id); return f ? f.farm_name || f.full_name : '' }
  const tabs = [
    { key: 'open', label: 'Needs attention', test: (r) => r.status === 'Pending' || r.status === 'Under Review' },
    ...REPORT_STATUSES.map((s) => ({ key: s, label: s, test: (r) => r.status === s })),
    { key: 'all', label: 'All', test: () => true },
  ]
  const words = search.trim().toLowerCase()
  const rows = (reports || [])
    .filter(tabs.find((t) => t.key === tab).test)
    .filter((r) => category === 'all' || r.category === category)
    .filter((r) => !words || [r.subject, r.description, nameOf(r.buyer_id), r.order_id ? orderNumber(r.order_id) : ''].some((v) => (v || '').toLowerCase().includes(words)))
  const pager = usePages(rows, 10, [tab, category, search].join('|'))
  const opened = openId && reports ? reports.find((r) => r.report_id === openId) : null

  return (
    <div className="admin-page">
      <PageHead title="Feedback & Reports" subtitle="What buyers told eFarm. Reply to them here; internal notes are only for admins." />
      {notice && <p className="admin-notice admin-notice--ok" role="status">{notice}</p>}
      {error && <p className="admin-notice admin-notice--error">Could not load reports: {error}</p>}
      {opened && (
        <Detail report={opened} buyer={nameOf(opened.buyer_id)} buyerEmail={data.profiles.find((p) => p.user_id === opened.buyer_id)?.email} farm={farmOf(opened.farmer_id)}
          onClose={() => setParams(new URLSearchParams({ tab }))}
          onSaved={async (text) => { await load(); setParams(new URLSearchParams({ tab, open: String(opened.report_id), notice: text })) }} />
      )}
      <Panel title="Reports" icon={AlertIcon}>
        <div className="admin-tabs" role="tablist" aria-label="Report status">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.key)}>
              {t.label} ({(reports || []).filter(t.test).length})
            </button>
          ))}
        </div>
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, text, buyer or order..." aria-label="Search reports" />
          </label>
          <label className="admin-input">
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.short}</option>)}
            </select>
          </label>
        </div>
        {!reports ? <p className="admin-empty">Loading…</p> : rows.length === 0 ? <p className="admin-empty">No reports here.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Report</th><th>Buyer</th><th>Category</th><th>Order / farm</th><th>Sent</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {pager.shown.map((r) => (
                  <tr key={r.report_id}>
                    <td><strong>{r.subject}</strong>{r.attachments.length > 0 && <span className="admin-cell-sub">{r.attachments.length} photo{r.attachments.length > 1 ? 's' : ''}</span>}</td>
                    <td>{nameOf(r.buyer_id)}</td>
                    <td>{CATEGORY_LABEL[r.category]}</td>
                    <td>{r.order_id ? <Link to={`/admin/orders?open=${r.order_id}`} className="admin-link">{orderNumber(r.order_id)}</Link> : '—'}{r.farmer_id && <span className="admin-cell-sub">{farmOf(r.farmer_id)}</span>}</td>
                    <td>{formatDateTime(r.created_at)}</td>
                    <td><span className={`admin-pill admin-pill--${PILL[r.status]}`}>{r.status}</span></td>
                    <td><button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={() => { setParams(new URLSearchParams({ tab, open: String(r.report_id) })); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="reports" />
      </Panel>
    </div>
  )
}

function Detail({ report, buyer, buyerEmail, farm, onClose, onSaved }) {
  const [status, setStatus] = useState(report.status)
  const [reply, setReply] = useState(report.admin_reply || '')
  const [notes, setNotes] = useState([])
  const [note, setNote] = useState('')
  const [links, setLinks] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setStatus(report.status)
    setReply(report.admin_reply || '')
    fetchNotes(report.report_id).then(setNotes).catch(() => setNotes([]))
    Promise.all(report.attachments.map((p) => photoLink(p).catch(() => ''))).then(setLinks)
  }, [report])

  async function save() {
    setBusy(true)
    setError('')
    try {
      await updateReport(report.report_id, status, reply === (report.admin_reply || '') ? null : reply)
      onSaved(status !== report.status || reply !== (report.admin_reply || '') ? 'Saved. The buyer was notified.' : 'Saved.')
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  async function saveNote() {
    if (note.trim().length < 2) return
    setBusy(true)
    setError('')
    try {
      await addNote(report.report_id, note)
      setNote('')
      setNotes(await fetchNotes(report.report_id))
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <section className="admin-panel afb" aria-labelledby="afb-title">
      <div className="av-review__head">
        <div>
          <p className="afb__kicker">{CATEGORY_LABEL[report.category]} · {formatDateTime(report.created_at)}</p>
          <h2 id="afb-title" className="afb__title">{report.subject}</h2>
        </div>
        <button type="button" className="admin-link" onClick={onClose}>Close ×</button>
      </div>
      <div className="av-review__grid">
        <div className="afb__main">
          <dl className="av-facts">
            <div><dt>Buyer</dt><dd>{buyer}{buyerEmail && <span className="admin-cell-sub">{buyerEmail}</span>}</dd></div>
            {report.order_id && <div><dt>Order</dt><dd><Link to={`/admin/orders?open=${report.order_id}`} className="admin-link">{orderNumber(report.order_id)}</Link></dd></div>}
            {report.farmer_id && <div><dt>Farm</dt><dd>{farm}</dd></div>}
          </dl>
          <p className="afb__text">{report.description}</p>
          {links.length > 0 && (
            <div className="afb__photos">{links.map((u, i) => u && <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Photo ${i + 1} from the buyer`} /></a>)}</div>
          )}
        </div>
        <div className="afb__side">
          <label className="afb__label" htmlFor="afb-status">Status</label>
          <select id="afb-status" className="afb__select" value={status} onChange={(e) => setStatus(e.target.value)}>
            {REPORT_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <label className="afb__label" htmlFor="afb-reply">Reply to the buyer <span className="admin-muted">(the buyer sees this)</span></label>
          <textarea id="afb-reply" className="afb__textarea" rows={4} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="e.g. We talked to the farmer. Your rice will be replaced this Saturday." />
          {error && <p className="admin-danger-text">{error}</p>}
          <div className="av-review__actions">
            <button type="button" className="admin-btn admin-btn--green" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save and notify buyer'}</button>
          </div>
          <div className="afb__notes">
            <p className="afb__label">Internal notes <span className="admin-muted">(admins only)</span></p>
            {notes.length === 0 ? <p className="admin-muted">No notes yet.</p> : (
              <ul>{notes.map((n) => <li key={n.note_id}><strong>{n.admin_name || 'Admin'}</strong> · <span className="admin-muted">{formatDateTime(n.created_at)}</span><p>{n.body}</p></li>)}</ul>
            )}
            <textarea className="afb__textarea" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note for other admins…" aria-label="New internal note" />
            <button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={saveNote} disabled={busy || note.trim().length < 2}>Add note</button>
          </div>
        </div>
      </div>
    </section>
  )
}
