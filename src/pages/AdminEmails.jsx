import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pager, usePages } from '../components/admin/AdminUi'
import { MailIcon, SearchIcon } from '../components/admin/AdminIcons'
import { orderNumber, formatDateTime } from '../lib/orders'
import { fetchEmailOutbox, retryEmail, sendQueuedNow, EMAIL_KIND, EMAIL_STATUS } from '../lib/emails'

// Order Emails (admins) — /admin/emails
// Every order email the database queued (order confirmed / completed, refund processed, new order for
// farmers) and whether it was sent. Failed emails are retried automatically up to 5 times; an admin can
// retry one again (for example after the buyer's email address was fixed). Nothing here changes an order.
export default function AdminEmails() {
  const { data } = useAdminData()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(null)

  const load = useCallback(() => fetchEmailOutbox().then((r) => { setRows(r); setError('') }).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const person = (id) => data.profiles.find((p) => p.user_id === id)
  const nameOf = (id) => person(id)?.full_name || 'Deleted account'
  const tabs = [
    { key: 'all', label: 'All', test: () => true },
    { key: 'problem', label: 'Failed / not sent', test: (r) => r.status === 'failed' || r.status === 'skipped' },
    { key: 'waiting', label: 'Waiting', test: (r) => r.status === 'pending' || r.status === 'sending' },
    { key: 'sent', label: 'Sent', test: (r) => r.status === 'sent' },
  ]
  const words = search.trim().toLowerCase()
  const shown = (rows || [])
    .filter(tabs.find((t) => t.key === tab).test)
    .filter((r) => !words || [EMAIL_KIND[r.kind], nameOf(r.recipient_id), r.sent_to, orderNumber(r.order_id), r.last_error].some((v) => (v || '').toLowerCase().includes(words)))
  const pager = usePages(shown, 15, [tab, search].join('|'))
  const count = (test) => (rows || []).filter(test).length
  const problems = count(tabs[1].test)

  async function retry(r) {
    setBusy(r.email_id); setNotice(null)
    try {
      await retryEmail(r.email_id)
      let text = `The ${EMAIL_KIND[r.kind].toLowerCase()} email for ${orderNumber(r.order_id)} will be tried again.`
      try {
        const res = await sendQueuedNow()
        text += res.sent ? ` Sent: ${res.sent}.` : res.failed ? ' It failed again — check the error.' : ''
      } catch {
        text += ' It will be sent within 10 minutes.'
      }
      setNotice({ type: 'ok', text })
    } catch (err) {
      setNotice({ type: 'error', text: err.message })
    }
    await load(); setBusy(null)
  }

  async function sendNow() {
    setBusy('all'); setNotice(null)
    try {
      const res = await sendQueuedNow()
      setNotice({ type: res.failed ? 'error' : 'ok', text: `Done. Sent ${res.sent}, failed ${res.failed}, not sent ${res.skipped}.` })
    } catch (err) {
      setNotice({ type: 'error', text: `The email sender could not be reached: ${err.message}` })
    }
    await load(); setBusy(null)
  }

  return (
    <div className="admin-page">
      <PageHead title="Order Emails" subtitle="Emails sent automatically when an order is confirmed or completed, a refund is recorded, or a farmer gets a new order. Nothing here changes an order." />
      {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}
      {error && <p className="admin-notice admin-notice--error">Could not load the emails: {error}. Is supabase/20_email_notifications.sql installed?</p>}
      {rows && (
        <div className="arv-tiles">
          <div className="arv-tile"><span>Sent</span><strong>{count(tabs[3].test)}</strong></div>
          <div className="arv-tile"><span>Waiting</span><strong>{count(tabs[2].test)}</strong></div>
          <div className={problems ? 'arv-tile arv-tile--warn' : 'arv-tile'}><span>Failed / not sent</span><strong>{problems}</strong></div>
          <div className="arv-tile"><span>All emails</span><strong>{rows.length}</strong></div>
        </div>
      )}
      <Panel title="Email log" icon={MailIcon}
        action={<button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={sendNow} disabled={busy !== null}>{busy === 'all' ? 'Sending…' : 'Send queued emails now'}</button>}>
        <div className="admin-tabs" role="tablist" aria-label="Which emails">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.key)}>
              {t.label} ({count(t.test)})
            </button>
          ))}
        </div>
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order, person, email or error..." aria-label="Search emails" />
          </label>
        </div>
        {!rows ? <p className="admin-empty">{error ? '—' : 'Loading…'}</p> : shown.length === 0 ? <p className="admin-empty">No emails here.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table aem-table">
              <thead><tr><th>Email</th><th>To</th><th>Order</th><th>Status</th><th>Time</th><th></th></tr></thead>
              <tbody>
                {pager.shown.map((r) => {
                  const st = EMAIL_STATUS[r.status] || { label: r.status, tone: 'grey' }
                  return (
                    <tr key={r.email_id}>
                      <td><strong>{EMAIL_KIND[r.kind] || r.kind}</strong><span className="admin-cell-sub">#{r.email_id}</span></td>
                      <td>{nameOf(r.recipient_id)}<span className="admin-cell-sub">{r.recipient_role === 'farmer' ? 'Farmer' : 'Buyer'}{r.sent_to ? ` · ${r.sent_to}` : ''}</span></td>
                      <td><Link to={`/admin/orders?open=${r.order_id}`} className="admin-link">{orderNumber(r.order_id)}</Link></td>
                      <td>
                        <span className={`admin-pill admin-pill--${st.tone}`}>{st.label}</span>
                        {r.attempts > 1 && <span className="admin-cell-sub">{r.attempts} tries</span>}
                        {r.last_error && r.status !== 'sent' && <span className="admin-cell-sub aem-error">{r.last_error}</span>}
                      </td>
                      <td>{formatDateTime(r.sent_at || r.event_at)}<span className="admin-cell-sub">{r.sent_at ? 'sent' : 'queued'}</span></td>
                      <td>
                        {(r.status === 'failed' || r.status === 'skipped') && (
                          <button type="button" className="admin-btn admin-btn--outline admin-btn--small" disabled={busy !== null} onClick={() => retry(r)}>
                            {busy === r.email_id ? 'Retrying…' : 'Retry'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="emails" />
        <p className="admin-muted aem-foot">A failed email is tried again automatically every 10 minutes, up to 5 times. “Not sent” means the account has no valid email address or is not active.</p>
      </Panel>
    </div>
  )
}
