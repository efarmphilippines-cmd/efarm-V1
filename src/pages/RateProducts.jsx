import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchOrder, fetchPeople, orderNumber, formatDateTime } from '../lib/orders'
import { fetchMyReviews, submitReview, canEdit, EDIT_DAYS, STAR_WORDS } from '../lib/reviews'
import { Stars, StarInput } from '../components/Reviews'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import './BuyerFlow.css'

// Rate Products (buyers) — /orders/rate?id=12
// Only for the buyer's own COMPLETED order (after "Order Received"). One review per product line;
// the buyer can leave and come back later (the order stays under "To rate" in My Orders).
export default function RateProducts() {
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const orderId = Number(params.get('id'))
  const justReceived = params.get('received') === '1'
  const [order, setOrder] = useState(null)
  const [farmer, setFarmer] = useState(null)
  const [mine, setMine] = useState([])
  const [state, setState] = useState('loading')
  const [done, setDone] = useState(null) // { count, left }

  const load = useCallback(async () => {
    if (!Number.isInteger(orderId) || orderId <= 0) return setState('missing')
    try {
      const row = await fetchOrder(orderId)
      if (!row || row.buyer_id !== profile.user_id) return setState('missing')
      const [people, reviews] = await Promise.all([fetchPeople([row.farmer_id]).catch(() => ({})), fetchMyReviews(profile.user_id, orderId)])
      setOrder(row); setFarmer(people[row.farmer_id] ?? null); setMine(reviews); setState('ready')
    } catch {
      setState('error')
    }
    return undefined
  }, [orderId, profile.user_id])
  useEffect(() => { setDone(null); setState('loading'); load() }, [load])
  useEffect(() => { if (done) window.scrollTo?.(0, 0) }, [done])

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">This page could not be loaded. Please refresh.</p></div>
  if (state === 'missing') {
    return <div className="cf-page"><div className="cf-shell bf"><div className="cf-card bf-empty"><h1>Order not found</h1><p>We could not find this order in your account.</p><Link to="/orders" className="cf-btn cf-btn--primary">Back to My Orders</Link></div></div></div>
  }

  const farmName = farmer?.farm_name || farmer?.full_name || 'the farm'
  if (done) {
    return (
      <div className="cf-page">
        <div className="cf-shell bf">
          <section className="cf-card bf-done" aria-labelledby="bf-done-title">
            <span className="bf-done__icon" aria-hidden="true">★</span>
            <h1 id="bf-done-title">Thank you for your review!</h1>
            <p>Your rating and feedback have been successfully submitted. Thank you for supporting our local farmers!</p>
            {done.left > 0 && <p className="cf-hint">{done.left} {done.left === 1 ? 'product is' : 'products are'} still waiting for your rating. You can rate {done.left === 1 ? 'it' : 'them'} any time from My Orders › To rate.</p>}
            <div className="bf-actions bf-actions--center">
              <Link to="/orders" className="cf-btn cf-btn--primary">Back to My Orders</Link>
              {done.left > 0 ? <button type="button" className="cf-btn cf-btn--ghost" onClick={() => setDone(null)}>Rate the other products</button>
                : <Link to={`/orders/view?id=${order.order_id}`} className="cf-btn cf-btn--ghost">View order</Link>}
            </div>
          </section>
        </div>
      </div>
    )
  }

  const byItem = Object.fromEntries(mine.map((r) => [r.order_item_id, r]))
  return (
    <div className="cf-page">
      <div className="cf-shell bf">
        <Link to="/orders" className="dp__back">← My Orders</Link>
        {justReceived && (
          <p className="cf-note cf-note--ok bf-banner" role="status"><strong>Order received. Thank you!</strong> Rate your products now, or later from My Orders › To rate.</p>
        )}
        <header className="bf-head">
          <h1>Rate Products</h1>
          <p>Your rating helps other buyers and the farmer. It is shown with your first name and last initial only.</p>
        </header>
        <dl className="cf-card bf-strip">
          <div><dt>Order</dt><dd>{orderNumber(order.order_id)}</dd></div>
          <div><dt>Farmer</dt><dd>{farmName}</dd></div>
          <div><dt>Received</dt><dd>{order.received_at ? formatDateTime(order.received_at) : order.completed_at ? formatDateTime(order.completed_at) : '—'}</dd></div>
        </dl>
        {order.order_status !== 'Completed' ? (
          <div className="cf-card bf-card">
            <h2 className="bf-card__title">You can rate after you receive the order</h2>
            <p className="bf-muted">{order.order_status === 'HandedOver' ? 'Open the order and tap “Order Received” first.' : 'This order is not completed yet.'}</p>
            <Link to={`/orders/view?id=${order.order_id}`} className="cf-btn cf-btn--primary">View order</Link>
          </div>
        ) : (
          <RateForm key={`${order.order_id}-${mine.length}`} order={order} byItem={byItem} onDone={async (count) => { await load(); const left = order.order_items.length - (await fetchMyReviews(profile.user_id, order.order_id)).length; setDone({ count, left }) }} />
        )}
      </div>
    </div>
  )
}

function RateForm({ order, byItem, onDone }) {
  // one draft per product line: products already reviewed start closed (Edit opens them)
  const [drafts, setDrafts] = useState(() => Object.fromEntries(order.order_items.map((i) => {
    const r = byItem[i.order_item_id]
    return [i.order_item_id, { open: !r, rating: r?.rating || 0, quality: r?.quality_rating || 0, packaging: r?.packaging_rating || 0, experience: r?.experience_rating || 0, comment: r?.comment || '' }]
  })))
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (id, patch) => { setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } })); setErrors((e) => ({ ...e, [id]: '', form: '' })) }
  const openIds = order.order_items.filter((i) => drafts[i.order_item_id].open).map((i) => i.order_item_id)

  async function submit(event) {
    event.preventDefault()
    const found = {}
    for (const id of openIds) {
      const d = drafts[id]
      if (byItem[id] && !d.rating) found[id] = 'Choose 1 to 5 stars.'
      if (d.comment.trim().length > 1000) found[id] = 'The comment can be at most 1000 characters.'
      if (!d.rating && d.comment.trim()) found[id] = 'Choose 1 to 5 stars for your comment.'
    }
    const toSend = openIds.filter((id) => drafts[id].rating)
    if (!toSend.length && !Object.keys(found).length) found.form = 'Choose stars for at least one product.'
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      for (const id of toSend) {
        const d = drafts[id]
        await submitReview({ orderItemId: id, rating: d.rating, quality: d.quality, packaging: d.packaging, experience: d.experience, comment: d.comment })
      }
      await onDone(toSend.length)
    } catch (err) {
      setErrors({ form: err.message })
      setBusy(false)
    }
  }

  return (
    <form className="bf-rate" onSubmit={submit} noValidate aria-label="Rate products">
      {order.order_items.map((item) => {
        const id = item.order_item_id
        const d = drafts[id]
        const r = byItem[id]
        const name = item.products?.product_name ?? 'Product'
        return (
          <section key={id} className="cf-card bf-product" aria-label={name}>
            <div className="bf-product__head">
              {item.products?.image_url ? <img src={item.products.image_url} alt="" /> : <span className="bf-thumb" aria-hidden="true" />}
              <div>
                <h2>{name}</h2>
                <p>Quantity purchased: {item.quantity} {item.products?.unit ?? ''}</p>
              </div>
              {r && !d.open && <span className="bf-rated">✓ Rated</span>}
            </div>
            {r && !d.open ? (
              <div className="bf-product__done">
                {r.is_hidden && <p className="cf-note cf-note--error">Hidden by eFarm. Reason: {r.hidden_reason}. Other people cannot see this review.</p>}
                <p className="bf-product__stars"><Stars value={r.rating} size={17} /> <span>{STAR_WORDS[r.rating]}</span></p>
                {(r.quality_rating || r.packaging_rating || r.experience_rating) && (
                  <p className="bf-chips">
                    {r.quality_rating ? <span>Quality {r.quality_rating}/5</span> : null}
                    {r.packaging_rating ? <span>Packaging {r.packaging_rating}/5</span> : null}
                    {r.experience_rating ? <span>Overall experience {r.experience_rating}/5</span> : null}
                  </p>
                )}
                {r.comment && <p className="bf-product__comment">{r.comment}</p>}
                {canEdit(r) ? <button type="button" className="cf-link" onClick={() => set(id, { open: true })}>Edit review</button>
                  : !r.is_hidden && <p className="cf-hint">Reviews can be edited for {EDIT_DAYS} days after posting.</p>}
              </div>
            ) : (
              <div className="bf-product__form">
                <StarInput name={`r-${id}`} label="Product rating" value={d.rating} onChange={(n) => set(id, { rating: n })} error={errors[id]} />
                <div className="bf-product__more">
                  <StarInput name={`q-${id}`} label="Product quality" optional value={d.quality} onChange={(n) => set(id, { quality: n })} />
                  <StarInput name={`p-${id}`} label="Packaging" optional value={d.packaging} onChange={(n) => set(id, { packaging: n })} />
                  <StarInput name={`e-${id}`} label="Overall experience" optional value={d.experience} onChange={(n) => set(id, { experience: n })} />
                </div>
                <div className="cf-field">
                  <label htmlFor={`c-${id}`}>Comment <span className="cf-opt">(optional)</span></label>
                  <textarea id={`c-${id}`} rows={3} maxLength={1000} value={d.comment} placeholder="How was the product? e.g. fresh, dry, well packed" onChange={(e) => set(id, { comment: e.target.value })} />
                  <p className="cf-hint">{d.comment.trim().length}/1000 · Please do not include phone numbers or addresses.</p>
                </div>
                {r && <button type="button" className="cf-link" onClick={() => set(id, { open: false })}>Cancel editing</button>}
              </div>
            )}
          </section>
        )
      })}
      {errors.form && <p className="cf-note cf-note--error" role="alert">{errors.form}</p>}
      {openIds.length > 0 && (
        <div className="cf-card bf-submit">
          <p className="cf-hint">Products without stars stay under “To rate”, so you can rate them later.</p>
          <div className="bf-actions">
            <Link to="/orders" className="cf-btn cf-btn--ghost">Rate later</Link>
            <button type="submit" className="cf-btn cf-btn--primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit Review'}</button>
          </div>
        </div>
      )}
    </form>
  )
}
