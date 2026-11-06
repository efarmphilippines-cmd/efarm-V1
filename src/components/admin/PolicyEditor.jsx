import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import PolicyText from '../PolicyText'
import ConfirmDialog from '../ConfirmDialog'
import { fetchSiteText, saveSiteText, formatDateTime, POLICY_KEY } from '../../lib/orders'
import '../../pages/CancellationPolicy.css'

// Admin › Account Settings: edit the Cancellation Policy shown at checkout and on /policy/cancellation.
// Saving raises the version number; buyers must tick the box again for the new version.
export default function PolicyEditor() {
  const [policy, setPolicy] = useState(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)

  const load = () => fetchSiteText(POLICY_KEY).then((row) => { setPolicy(row); setTitle(row?.title || ''); setBody(row?.body || '') }).catch(() => setPolicy(false))
  useEffect(() => { load() }, [])

  async function save() {
    setBusy(true)
    setError('')
    try {
      const version = await saveSiteText(POLICY_KEY, title, body)
      setNotice({ type: 'ok', text: `The policy was saved as version ${version}. Buyers accept the new version at their next checkout.` })
      setEditing(false)
      setAsking(false)
      await load()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const tooShort = body.trim().length < 20
  return (
    <section className="cf-card acc__card" aria-labelledby="ads-policy" id="policy">
      <div className="acc__head">
        <div>
          <h2 id="ads-policy">Cancellation Policy</h2>
          <p>Shown at checkout (buyers must tick it) and on the <Link to="/policy/cancellation">policy page</Link>.</p>
        </div>
        {!editing && policy && <button type="button" className="cf-btn cf-btn--ghost acc__edit" onClick={() => { setNotice(null); setEditing(true) }}>Edit</button>}
      </div>
      {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      {policy === false && <p className="cf-error">The policy could not be loaded (is SQL 14 installed?).</p>}
      {policy && !editing && (
        <>
          <p className="cf-hint">Version {policy.version} · updated {formatDateTime(policy.updated_at)}</p>
          <details className="dp-policy">
            <summary>Show the current text</summary>
            <PolicyText body={policy.body} />
          </details>
        </>
      )}
      {editing && (
        <form className="adm-policy" onSubmit={(e) => { e.preventDefault(); if (!tooShort) setAsking(true) }} noValidate>
          <div className="cf-field">
            <label htmlFor="pol-title">Title</label>
            <input id="pol-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="cf-field">
            <label htmlFor="pol-body">Text</label>
            <textarea id="pol-body" rows={14} value={body} maxLength={8000} onChange={(e) => setBody(e.target.value)} />
            <p className="cf-hint">Start a line with “## ” for a heading. Leave an empty line between paragraphs. Only publish rules that eFarm really follows.</p>
            {tooShort && <p className="cf-error">The text is too short.</p>}
          </div>
          <div className="cf-actions acc__actions">
            <button type="button" className="cf-btn cf-btn--ghost" onClick={() => { setEditing(false); setTitle(policy.title); setBody(policy.body) }}>Cancel</button>
            <button type="submit" className="cf-btn cf-btn--primary" disabled={tooShort}>Save new version</button>
          </div>
        </form>
      )}
      <ConfirmDialog open={asking} busy={busy} error={error} title="Publish the new policy?"
        text={`It becomes version ${policy ? policy.version + 1 : ''}. Buyers who are checking out right now will be asked to read it again.`}
        confirmLabel="Yes, publish" busyLabel="Saving…" onConfirm={save} onCancel={() => !busy && setAsking(false)} />
    </section>
  )
}
