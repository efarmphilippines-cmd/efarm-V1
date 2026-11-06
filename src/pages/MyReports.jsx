import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchMyOrders, orderNumber, formatDateTime } from '../lib/orders'
import {
  CATEGORIES, CATEGORY_LABEL, fetchReports, checkReport, checkPhoto, uploadReportPhoto, removeReportPhotos, submitReport, photoLink,
} from '../lib/reports'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import '../components/PaymentBox.css'
import './MyReports.css'

// Feedback & Reports (buyers) — /account/reports
// Send feedback or report a problem (order, payment, product, farmer) with up to 3 photos.
// Only you and eFarm admins can see what you send. eFarm replies here and you get a notification.
export default function MyReports() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const [reports, setReports] = useState(null)
  const [orders, setOrders] = useState([])
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState(null)
  const writing = params.get('new') === '1'
  const openId = Number(params.get('open')) || null

  const load = useCallback(async () => {
    try {
      const [rows, mine] = await Promise.all([fetchReports(), fetchMyOrders('buyer', profile.user_id)])
      setReports(rows)
      setOrders(mine)
    } catch {
      setError(true)
    }
  }, [profile.user_id])

  useEffect(() => { load() }, [load])

  const startNew = () => setParams(new URLSearchParams({ new: '1' }))

  return (
    <div className="cf-page">
      <div className="cf-shell rpt">
        <header className="rp__head">
          <div>
            <h1>Feedback &amp; Reports</h1>
            <p>Tell eFarm about your shopping experience or report a problem. Only you and eFarm admins can see what you send.</p>
          </div>
          {!writing && <button type="button" className="cf-btn cf-btn--primary" onClick={startNew}>New report</button>}
        </header>

        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
        {error && <p className="cf-note cf-note--error">Your reports could not be loaded. Please refresh the page.</p>}

        {writing && (
          <ReportForm userId={profile.user_id} orders={orders} preset={{ orderId: Number(params.get('order')) || '', category: params.get('category') || '' }}
            onCancel={() => setParams(new URLSearchParams())}
            onSent={async (id) => { setNotice({ type: 'ok', text: 'Thank you. Your report was sent to eFarm. We will reply here and notify you.' }); setParams(new URLSearchParams({ open: String(id) })); await load() }} />
        )}

        {reports && (
          reports.length === 0 && !writing ? (
            <div className="cf-card rp-empty">
              <p>You have not sent any feedback or reports yet.</p>
              <button type="button" className="cf-btn cf-btn--ghost" onClick={startNew}>Send feedback</button>
            </div>
          ) : (
            <ul className="rp-list">
              {reports.map((r) => <ReportCard key={r.report_id} report={r} open={openId === r.report_id} />)}
            </ul>
          )
        )}
      </div>
    </div>
  )
}

function ReportCard({ report, open }) {
  const [links, setLinks] = useState([])
  const [expanded, setExpanded] = useState(open)
  useEffect(() => { if (open) setExpanded(true) }, [open])
  useEffect(() => {
    let cancelled = false
    if (expanded && report.attachments.length) Promise.all(report.attachments.map((p) => photoLink(p).catch(() => ''))).then((l) => !cancelled && setLinks(l))
    return () => { cancelled = true }
  }, [expanded, report.attachments])
  return (
    <li className={`cf-card rp-card${open ? ' is-open' : ''}`} id={`report-${report.report_id}`}>
      <button type="button" className="rp-card__top" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
        <span>
          <strong>{report.subject}</strong>
          <span className="rp-card__meta">{CATEGORY_LABEL[report.category]}{report.order_id ? ` · Order ${orderNumber(report.order_id)}` : ''} · {formatDateTime(report.created_at)}</span>
        </span>
        <span className={`rp-status rp-status--${report.status.toLowerCase().replace(' ', '-')}`}>{report.status}</span>
      </button>
      {expanded && (
        <div className="rp-card__body">
          <p className="rp-card__text">{report.description}</p>
          {links.length > 0 && (
            <div className="rp-photos">{links.map((u, i) => u && <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Photo ${i + 1} you attached`} /></a>)}</div>
          )}
          {report.order_id && <Link to={`/orders/view?id=${report.order_id}`} className="cf-link">View order {orderNumber(report.order_id)}</Link>}
          {report.admin_reply ? (
            <div className="rp-reply">
              <strong>Reply from eFarm</strong>{report.replied_at ? <span> · {formatDateTime(report.replied_at)}</span> : null}
              <p>{report.admin_reply}</p>
            </div>
          ) : (
            <p className="cf-hint">{report.status === 'Pending' ? 'eFarm has not reviewed this yet.' : 'eFarm is looking into this.'}</p>
          )}
        </div>
      )}
    </li>
  )
}

function ReportForm({ userId, orders, preset, onCancel, onSent }) {
  const [category, setCategory] = useState(CATEGORIES.some((c) => c.value === preset.category) ? preset.category : preset.orderId ? 'order' : '')
  const [orderId, setOrderId] = useState(preset.orderId || '')
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState([]) // { file, url }
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const needsOrder = CATEGORIES.find((c) => c.value === category)?.needsOrder

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  function pick(event) {
    const chosen = [...event.target.files]
    event.target.value = ''
    const problems = chosen.map(checkPhoto).filter(Boolean)
    if (problems.length) return setErrors((e) => ({ ...e, photos: problems[0] }))
    if (photos.length + chosen.length > 3) return setErrors((e) => ({ ...e, photos: 'You can attach up to 3 photos.' }))
    setErrors((e) => ({ ...e, photos: '' }))
    setPhotos((list) => [...list, ...chosen.map((file) => ({ file, url: URL.createObjectURL(file) }))])
  }

  async function send(event) {
    event.preventDefault()
    const found = checkReport({ category, subject, description, orderId })
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    const uploaded = []
    try {
      for (const p of photos) uploaded.push(await uploadReportPhoto(userId, p.file))
      const id = await submitReport({ category, subject, description, orderId: orderId ? Number(orderId) : null, attachments: uploaded })
      onSent(id)
    } catch (err) {
      await removeReportPhotos(uploaded).catch(() => {})
      setErrors({ form: err.message })
      setBusy(false)
    }
  }

  return (
    <form className="cf-card rp-form" onSubmit={send} noValidate aria-label="New report">
      <h2>New report</h2>
      <div className="cf-field">
        <label htmlFor="rp-category">What is it about? <span className="cf-req" aria-hidden="true">*</span></label>
        <select id="rp-category" value={category} onChange={(e) => { setCategory(e.target.value); setErrors((x) => ({ ...x, category: '', order: '' })) }} aria-invalid={Boolean(errors.category)}>
          <option value="">Choose…</option>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        {errors.category && <p className="cf-error">{errors.category}</p>}
      </div>
      <div className="cf-field">
        <label htmlFor="rp-order">Order {needsOrder ? <span className="cf-req" aria-hidden="true">*</span> : <span className="cf-opt">(optional)</span>}</label>
        <select id="rp-order" value={orderId} onChange={(e) => { setOrderId(e.target.value); setErrors((x) => ({ ...x, order: '' })) }} aria-invalid={Boolean(errors.order)}>
          <option value="">{needsOrder ? 'Choose the order…' : 'Not about a specific order'}</option>
          {orders.map((o) => <option key={o.order_id} value={o.order_id}>{orderNumber(o.order_id)} · {formatDateTime(o.order_date)} · {o.order_status}</option>)}
        </select>
        {errors.order && <p className="cf-error">{errors.order}</p>}
      </div>
      <div className="cf-field">
        <label htmlFor="rp-subject">Title <span className="cf-req" aria-hidden="true">*</span></label>
        <input id="rp-subject" value={subject} maxLength={100} placeholder="e.g. Rice was wet when I picked it up" onChange={(e) => { setSubject(e.target.value); setErrors((x) => ({ ...x, subject: '' })) }} aria-invalid={Boolean(errors.subject)} />
        {errors.subject && <p className="cf-error">{errors.subject}</p>}
      </div>
      <div className="cf-field">
        <label htmlFor="rp-description">What happened? <span className="cf-req" aria-hidden="true">*</span></label>
        <textarea id="rp-description" rows={5} maxLength={2000} value={description} placeholder="Describe the problem or your feedback. Include dates and amounts if it is about a payment."
          onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: '' })) }} aria-invalid={Boolean(errors.description)} />
        <p className="cf-hint">{description.trim().length}/2000</p>
        {errors.description && <p className="cf-error">{errors.description}</p>}
      </div>
      <div className="cf-field">
        <span className="pb__upload-label">Photos <span className="cf-opt">(optional, up to 3)</span></span>
        <div className="rp-photos rp-photos--edit">
          {photos.map((p, i) => (
            <span key={p.url} className="rp-photo">
              <img src={p.url} alt={`Photo ${i + 1} to attach`} />
              <button type="button" className="rp-photo__x" aria-label={`Remove photo ${i + 1}`} onClick={() => { URL.revokeObjectURL(p.url); setPhotos((l) => l.filter((x) => x !== p)) }}>×</button>
            </span>
          ))}
          {photos.length < 3 && (
            <label className="rp-add">
              <input type="file" accept="image/jpeg,image/png" multiple onChange={pick} aria-label="Add photos" />
              <span>+ Add photo</span>
            </label>
          )}
        </div>
        <p className="cf-hint">JPG or PNG, up to 5 MB each. Photos are private (only you and eFarm admins).</p>
        {errors.photos && <p className="cf-error">{errors.photos}</p>}
      </div>
      {errors.form && <p className="cf-note cf-note--error" role="alert">{errors.form}</p>}
      <div className="cf-actions rp-form__actions">
        <button type="button" className="cf-btn cf-btn--ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
      </div>
    </form>
  )
}
