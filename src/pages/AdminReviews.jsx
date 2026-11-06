import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pager, usePages } from '../components/admin/AdminUi'
import { StarIcon, SearchIcon } from '../components/admin/AdminIcons'
import { Stars } from '../components/Reviews'
import { orderNumber, formatDateTime } from '../lib/orders'
import { fetchAllReviews, hideReview, STAR_WORDS } from '../lib/reviews'

// Reviews (admins) — /admin/reviews
// Every product review, including hidden ones. Admins can HIDE a review (a reason is required; it is
// written to the audit log and the buyer is told why) or show it again. Admins cannot change the stars
// or the words — there is no way to do that in the database.
export default function AdminReviews() {
  const { data } = useAdminData()
  const [params, setParams] = useSearchParams()
  const [reviews, setReviews] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(['low', 'hidden', 'all'].includes(params.get('tab')) ? params.get('tab') : 'all')
  const [search, setSearch] = useState('')
  const openId = Number(params.get('open')) || null
  const notice = params.get('notice')

  const load = useCallback(() => fetchAllReviews().then(setReviews).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const nameOf = (id) => data.profiles.find((p) => p.user_id === id)?.full_name || 'Deleted account'
  const farmOf = (r) => r.farmer?.farm_name || r.farmer?.full_name || '—'
  const tabs = [
    { key: 'all', label: 'All', test: () => true },
    { key: 'low', label: 'Low ratings (1–2 stars)', test: (r) => r.rating <= 2 },
    { key: 'hidden', label: 'Hidden', test: (r) => r.is_hidden },
  ]
  const words = search.trim().toLowerCase()
  const rows = (reviews || [])
    .filter(tabs.find((t) => t.key === tab).test)
    .filter((r) => !words || [r.products?.product_name, farmOf(r), r.comment, nameOf(r.buyer_id), orderNumber(r.order_id)].some((v) => (v || '').toLowerCase().includes(words)))
  const pager = usePages(rows, 12, [tab, search].join('|'))
  const opened = openId && reviews ? reviews.find((r) => r.review_id === openId) : null
  const visible = (reviews || []).filter((r) => !r.is_hidden)
  const avg = visible.length ? visible.reduce((a, r) => a + r.rating, 0) / visible.length : 0

  return (
    <div className="admin-page">
      <PageHead title="Reviews" subtitle="Product ratings from buyers who received their orders. You can hide a review with a reason, but never change it." />
      {notice && <p className="admin-notice admin-notice--ok" role="status">{notice}</p>}
      {error && <p className="admin-notice admin-notice--error">Could not load reviews: {error}</p>}
      {reviews && (
        <div className="arv-tiles">
          <div className="arv-tile"><span>Visible reviews</span><strong>{visible.length}</strong></div>
          <div className="arv-tile"><span>Average rating</span><strong>{visible.length ? avg.toFixed(1) : '—'}</strong>{visible.length > 0 && <Stars value={avg} size={14} />}</div>
          <div className="arv-tile arv-tile--warn"><span>Low ratings (1–2 stars)</span><strong>{visible.filter((r) => r.rating <= 2).length}</strong></div>
          <div className="arv-tile"><span>Hidden</span><strong>{reviews.length - visible.length}</strong></div>
        </div>
      )}
      {opened && (
        <Detail review={opened} buyer={nameOf(opened.buyer_id)} farm={farmOf(opened)} hiddenBy={opened.hidden_by ? nameOf(opened.hidden_by) : ''}
          onClose={() => setParams(new URLSearchParams({ tab }))}
          onSaved={async (text) => { await load(); setParams(new URLSearchParams({ tab, open: String(opened.review_id), notice: text })) }} />
      )}
      <Panel title="All reviews" icon={StarIcon}>
        <div className="admin-tabs" role="tablist" aria-label="Which reviews">
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.key)}>
              {t.label} ({(reviews || []).filter(t.test).length})
            </button>
          ))}
        </div>
        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product, farm, buyer, order or words..." aria-label="Search reviews" />
          </label>
        </div>
        {!reviews ? <p className="admin-empty">Loading…</p> : rows.length === 0 ? <p className="admin-empty">No reviews here.</p> : (
          <div className="admin-table-wrap">
            <table className="admin-table arv-table">
              <thead><tr><th>Product</th><th>Rating</th><th>Review</th><th>Buyer</th><th>Posted</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {pager.shown.map((r) => (
                  <tr key={r.review_id}>
                    <td><strong>{r.products?.product_name ?? 'Product'}</strong><span className="admin-cell-sub">{farmOf(r)}</span></td>
                    <td><Stars value={r.rating} size={13} /><span className="admin-cell-sub">{r.rating} · {STAR_WORDS[r.rating]}</span></td>
                    <td className="arv-text">{r.comment ? (r.comment.length > 90 ? `${r.comment.slice(0, 90)}…` : r.comment) : <span className="admin-muted">No comment</span>}</td>
                    <td>{nameOf(r.buyer_id)}<span className="admin-cell-sub">{orderNumber(r.order_id)}</span></td>
                    <td>{formatDateTime(r.created_at)}{r.updated_at && <span className="admin-cell-sub">edited</span>}</td>
                    <td><span className={`admin-pill admin-pill--${r.is_hidden ? 'red' : 'green'}`}>{r.is_hidden ? 'Hidden' : 'Visible'}</span></td>
                    <td><button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={() => { setParams(new URLSearchParams({ tab, open: String(r.review_id) })); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="reviews" />
      </Panel>
    </div>
  )
}

function Detail({ review, buyer, farm, hiddenBy, onClose, onSaved }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setReason(''); setError('') }, [review.review_id])

  async function change(hidden) {
    if (hidden && reason.trim().length < 5) return setError('Please give a reason (at least 5 characters). The buyer will see it.')
    setBusy(true)
    setError('')
    try {
      await hideReview(review.review_id, hidden, hidden ? reason : null)
      onSaved(hidden ? 'The review is hidden. The buyer was told why.' : 'The review is visible again. The buyer was notified.')
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <section className="admin-panel afb arv-detail" aria-labelledby="arv-title">
      <div className="av-review__head">
        <div>
          <p className="afb__kicker">Review #{review.review_id} · {formatDateTime(review.created_at)}{review.updated_at ? ` · edited ${formatDateTime(review.updated_at)}` : ''}</p>
          <h2 id="arv-title" className="afb__title">{review.products?.product_name ?? 'Product'} — <Stars value={review.rating} size={16} /> {review.rating}/5</h2>
        </div>
        <button type="button" className="admin-link" onClick={onClose}>Close ×</button>
      </div>
      <div className="av-review__grid">
        <div className="afb__main">
          <dl className="av-facts">
            <div><dt>Buyer</dt><dd>{buyer}<span className="admin-cell-sub">Shown publicly as “{review.reviewer_name}”</span></dd></div>
            <div><dt>Order</dt><dd><Link to={`/admin/orders?open=${review.order_id}`} className="admin-link">{orderNumber(review.order_id)}</Link></dd></div>
            <div><dt>Farm</dt><dd>{farm}</dd></div>
            <div><dt>Quality</dt><dd>{review.quality_rating ? `${review.quality_rating}/5` : 'Not rated'}</dd></div>
            <div><dt>Packaging</dt><dd>{review.packaging_rating ? `${review.packaging_rating}/5` : 'Not rated'}</dd></div>
          </dl>
          <p className="afb__text">{review.comment || <span className="admin-muted">No comment, stars only.</span>}</p>
          <Link to={`/product?id=${review.product_id}&focus=reviews`} className="admin-link">See it on the product page ↗</Link>
        </div>
        <div className="afb__side">
          {review.is_hidden ? (
            <>
              <p className="arv-state arv-state--hidden"><strong>Hidden</strong>{hiddenBy ? ` by ${hiddenBy}` : ''}{review.hidden_at ? ` on ${formatDateTime(review.hidden_at)}` : ''}</p>
              <p className="afb__text">Reason given to the buyer: {review.hidden_reason}</p>
              {error && <p className="admin-danger-text">{error}</p>}
              <div className="av-review__actions">
                <button type="button" className="admin-btn admin-btn--green" disabled={busy} onClick={() => change(false)}>{busy ? 'Saving…' : 'Show again'}</button>
              </div>
            </>
          ) : (
            <>
              <p className="arv-state"><strong>Visible</strong> to everyone on the product page.</p>
              <p className="admin-muted arv-help">Hide only reviews that break the rules (e.g. phone numbers, insults, spam, not about the product). A low rating alone is not a reason to hide a review.</p>
              <label className="afb__label" htmlFor="arv-reason">Reason for hiding <span className="admin-muted">(the buyer sees this)</span></label>
              <textarea id="arv-reason" className="afb__textarea" rows={3} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setError('') }} placeholder="e.g. The comment contains a phone number." />
              {error && <p className="admin-danger-text">{error}</p>}
              <div className="av-review__actions">
                <button type="button" className="admin-btn admin-btn--danger" disabled={busy} onClick={() => change(true)}>{busy ? 'Saving…' : 'Hide review'}</button>
              </div>
            </>
          )}
          <p className="admin-muted arv-help">Hiding and showing are recorded in the audit log. The stars and words cannot be changed by admins.</p>
        </div>
      </div>
    </section>
  )
}
