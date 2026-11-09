import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import PolicyText from '../PolicyText'
import ConfirmDialog from '../ConfirmDialog'
import { fetchSiteText, saveSiteText, formatDateTime, POLICY_KEY } from '../../lib/orders'
import { fetchRules, fetchPolicyDraft, savePolicyDraft, activateRules, setRulesActive } from '../../lib/cancellations'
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
      {policy && <RulesPanel onPublished={load} />}
      <ConfirmDialog open={asking} busy={busy} error={error} title="Publish the new policy?"
        text={`It becomes version ${policy ? policy.version + 1 : ''}. Buyers who are checking out right now will be asked to read it again.`}
        confirmLabel="Yes, publish" busyLabel="Saving…" onConfirm={save} onCancel={() => !busy && setAsking(false)} />
    </section>
  )
}

// SQL 19: the new cancellation rules stay OFF until an admin publishes the reviewed draft here.
function RulesPanel({ onPublished }) {
  const [rules, setRules] = useState(null)
  const [draft, setDraft] = useState(undefined) // undefined = loading, null = none
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(null) // 'publish' | 'off' | 'on'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)

  const load = () => Promise.all([fetchRules(true), fetchPolicyDraft().catch(() => null)]).then(([r, d]) => { setRules(r); setDraft(d); setText(d?.body || '') })
  useEffect(() => { load() }, [])

  async function act() {
    setBusy(true)
    setError('')
    try {
      if (asking === 'publish') {
        const v = await activateRules()
        setNotice({ type: 'ok', text: `Published as version ${v}. The new cancellation rules are ON. Buyers accept the new policy at their next checkout; the GCash deadline applies to orders placed from now on.` })
        await onPublished?.()
      } else {
        await setRulesActive(asking === 'on')
        setNotice({ type: 'ok', text: asking === 'on' ? 'The cancellation rules are ON again.' : 'The cancellation rules are OFF. Nothing is cancelled automatically and buyers cannot send cancellation requests.' })
      }
      setAsking(null)
      await load()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  async function saveDraft() {
    setBusy(true)
    setError('')
    try {
      await savePolicyDraft(text)
      setEditing(false)
      setNotice({ type: 'ok', text: 'Draft saved. It is not published yet.' })
      await load()
    } catch (err) {
      setNotice({ type: 'error', text: err.message })
    }
    setBusy(false)
  }

  if (!rules) return null
  return (
    <div className="adm-rules" id="cancellation-rules">
      <div className="adm-rules__head">
        <h3>New cancellation rules</h3>
        <span className={rules.active ? 'adm-rules__state is-on' : 'adm-rules__state'}>{rules.active ? 'ON' : 'OFF'}</span>
      </div>
      <p className="cf-hint">Request cancellation (farmer approves or declines) · refund record before a paid order is cancelled · GCash payment deadline of 72 hours with a reminder and automatic cancellation · admin alerts after 48 hours.</p>
      {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      {draft ? (
        <>
          <p className="cf-hint">A draft of the new policy is waiting for review{draft.updated_at ? ` (saved ${formatDateTime(draft.updated_at)})` : ''}. Buyers do not see it yet.</p>
          {editing ? (
            <div className="cf-field">
              <label htmlFor="pol-draft">Draft text</label>
              <textarea id="pol-draft" rows={16} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="cf-actions acc__actions">
                <button type="button" className="cf-btn cf-btn--ghost" onClick={() => { setEditing(false); setText(draft.body) }}>Cancel</button>
                <button type="button" className="cf-btn cf-btn--primary" disabled={busy || text.trim().length < 20} onClick={saveDraft}>Save draft</button>
              </div>
            </div>
          ) : (
            <>
              <details className="dp-policy" open>
                <summary>Read the draft</summary>
                <PolicyText body={draft.body} />
              </details>
              <div className="cf-actions acc__actions">
                <button type="button" className="cf-btn cf-btn--ghost" onClick={() => setEditing(true)}>Edit draft</button>
                <button type="button" className="cf-btn cf-btn--primary" onClick={() => { setError(''); setAsking('publish') }}>Publish and turn on</button>
              </div>
            </>
          )}
        </>
      ) : (
        <div className="cf-actions acc__actions">
          {rules.active
            ? <button type="button" className="cf-btn cf-btn--ghost" onClick={() => { setError(''); setAsking('off') }}>Turn the rules off</button>
            : rules.from_policy_version ? <button type="button" className="cf-btn cf-btn--primary" onClick={() => { setError(''); setAsking('on') }}>Turn the rules back on</button>
              : <p className="cf-hint">No draft found. Run supabase/19_cancellation_rules.sql.</p>}
        </div>
      )}
      <ConfirmDialog open={Boolean(asking)} busy={busy} error={error}
        title={asking === 'publish' ? 'Publish the new policy and turn the rules on?' : asking === 'off' ? 'Turn the cancellation rules off?' : 'Turn the cancellation rules back on?'}
        text={asking === 'publish'
          ? 'The draft becomes the new Cancellation Policy version. From now on: buyers can request cancellation, paid orders are cancelled only with a refund record, and new GCash orders are cancelled automatically if no payment details arrive within 72 hours. Only publish if the rules were approved.'
          : asking === 'off' ? 'Buyers can no longer send cancellation requests and nothing is cancelled automatically. The policy text stays as it is.'
            : 'The published rules start working again.'}
        confirmLabel={asking === 'publish' ? 'Yes, publish and turn on' : asking === 'off' ? 'Yes, turn off' : 'Yes, turn on'} busyLabel="Saving…"
        onConfirm={act} onCancel={() => !busy && setAsking(null)} />
    </div>
  )
}
