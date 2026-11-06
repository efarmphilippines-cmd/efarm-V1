import { useEffect, useId, useState } from 'react'
import { fetchProductReviews, fetchProductSummary, STAR_WORDS } from '../lib/reviews'
import './Reviews.css'

// timestamps (not date-only values) → e.g. "Nov 6, 2026" in Philippine time
const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' }) : '')

const STAR_PATH = 'M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z'

// Read-only stars, e.g. 4.3 → four full stars and a partly filled fifth
export function Stars({ value, size = 16, label }) {
  const v = Math.max(0, Math.min(5, Number(value) || 0))
  return (
    <span className="rv-stars" role="img" aria-label={label ?? `${v.toFixed(1)} out of 5 stars`} style={{ '--rv-size': `${size}px` }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = Math.max(0, Math.min(1, v - (n - 1)))
        return (
          <span key={n} className="rv-star" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d={STAR_PATH} className="rv-star__bg" /></svg>
            <span className="rv-star__fill" style={{ width: `${fill * 100}%` }}>
              <svg viewBox="0 0 24 24"><path d={STAR_PATH} /></svg>
            </span>
          </span>
        )
      })}
    </span>
  )
}

// Small "★ 4.5 (12)" line for product cards and profiles; nothing when there are no reviews yet
export function RatingLine({ summary, className = '' }) {
  if (!summary || !summary.review_count) return null
  const n = summary.review_count
  return (
    <span className={`rv-line ${className}`}>
      <Stars value={summary.avg_rating} size={14} label={`Rated ${Number(summary.avg_rating).toFixed(1)} out of 5 from ${n} ${n === 1 ? 'review' : 'reviews'}`} />
      <strong aria-hidden="true">{Number(summary.avg_rating).toFixed(1)}</strong>
      <span aria-hidden="true">({n})</span>
    </span>
  )
}

// Star picker: a radio group, so it works with the keyboard and screen readers
export function StarInput({ value, onChange, label, name, optional = false, error }) {
  const id = useId()
  const [hover, setHover] = useState(0)
  const shown = hover || value || 0
  return (
    <fieldset className={`rv-input${error ? ' has-error' : ''}`} aria-describedby={error ? `${id}-err` : undefined}>
      <legend>{label}{optional ? <span className="cf-opt"> (optional)</span> : <span className="cf-req" aria-hidden="true"> *</span>}</legend>
      <div className="rv-input__row" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= shown ? 'rv-input__star is-on' : 'rv-input__star'} onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR_PATH} /></svg>
            <span className="sr-only">{n} {n === 1 ? 'star' : 'stars'} · {STAR_WORDS[n]}</span>
          </label>
        ))}
        <span className="rv-input__word" aria-hidden="true">{shown ? STAR_WORDS[shown] : ''}</span>
        {optional && value ? <button type="button" className="cf-link rv-input__clear" onClick={() => onChange(0)}>Clear</button> : null}
      </div>
      {error && <p className="cf-error" id={`${id}-err`}>{error}</p>}
    </fieldset>
  )
}

// ---------------------------------------------------------------------------------------------
// Product page: summary + list of visible reviews (anyone can read)
export function ProductReviews({ productId, focus = false }) {
  const [summary, setSummary] = useState(null)
  const [reviews, setReviews] = useState(null)
  const [shown, setShown] = useState(5)
  const [error, setError] = useState(false)

  useEffect(() => {
    let live = true
    Promise.all([fetchProductSummary(productId), fetchProductReviews(productId)])
      .then(([s, r]) => { if (live) { setSummary(s); setReviews(r) } })
      .catch(() => live && setError(true))
    return () => { live = false }
  }, [productId])

  useEffect(() => {
    if (focus && reviews) document.getElementById('reviews')?.scrollIntoView({ block: 'start' })
  }, [focus, reviews])

  const count = summary?.review_count || 0
  return (
    <section className="cf-card rv-section" id="reviews" aria-labelledby="rv-title">
      <h2 id="rv-title">Ratings &amp; reviews</h2>
      {error ? <p className="cf-hint">Reviews could not be loaded right now.</p> : !reviews ? <p className="cf-hint">Loading reviews…</p> : count === 0 ? (
        <p className="rv-empty">No reviews yet. Buyers can rate this product after they receive their order.</p>
      ) : (
        <>
          <div className="rv-summary">
            <div className="rv-summary__score">
              <strong>{Number(summary.avg_rating).toFixed(1)}</strong>
              <Stars value={summary.avg_rating} size={18} />
              <span>{count} {count === 1 ? 'review' : 'reviews'} from buyers who received their order</span>
            </div>
            <ul className="rv-bars" aria-label="Rating breakdown">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = summary[`stars_${n}`] || 0
                return (
                  <li key={n}>
                    <span className="rv-bars__n">{n}★</span>
                    <span className="rv-bars__track" aria-hidden="true"><span style={{ width: `${(c / count) * 100}%` }} /></span>
                    <span className="rv-bars__c">{c}<span className="sr-only"> {c === 1 ? 'review' : 'reviews'} with {n} {n === 1 ? 'star' : 'stars'}</span></span>
                  </li>
                )
              })}
            </ul>
            {(summary.avg_quality || summary.avg_packaging || summary.avg_experience) && (
              <dl className="rv-details">
                {summary.avg_quality && <div><dt>Quality</dt><dd><Stars value={summary.avg_quality} size={13} /> {Number(summary.avg_quality).toFixed(1)}</dd></div>}
                {summary.avg_packaging && <div><dt>Packaging</dt><dd><Stars value={summary.avg_packaging} size={13} /> {Number(summary.avg_packaging).toFixed(1)}</dd></div>}
                {summary.avg_experience && <div><dt>Overall experience</dt><dd><Stars value={summary.avg_experience} size={13} /> {Number(summary.avg_experience).toFixed(1)}</dd></div>}
              </dl>
            )}
          </div>
          <ul className="rv-list">
            {reviews.slice(0, shown).map((r) => <ReviewItem key={r.review_id} review={r} />)}
          </ul>
          {reviews.length > shown && (
            <button type="button" className="cf-btn cf-btn--ghost rv-more" onClick={() => setShown(shown + 10)}>Show more reviews ({reviews.length - shown})</button>
          )}
        </>
      )}
    </section>
  )
}

function ReviewItem({ review }) {
  return (
    <li className="rv-item">
      <div className="rv-item__top">
        <Stars value={review.rating} size={15} />
        <strong>{review.reviewer_name}</strong>
        <span className="rv-item__date">{formatDate(review.created_at)}{review.updated_at ? ' · edited' : ''}</span>
      </div>
      {(review.quality_rating || review.packaging_rating || review.experience_rating) && (
        <p className="rv-item__details">
          {review.quality_rating ? <span>Quality {review.quality_rating}/5</span> : null}
          {review.packaging_rating ? <span>Packaging {review.packaging_rating}/5</span> : null}
          {review.experience_rating ? <span>Overall experience {review.experience_rating}/5</span> : null}
        </p>
      )}
      {review.comment && <p className="rv-item__text">{review.comment}</p>}
      <p className="rv-item__verified">✓ Verified purchase</p>
    </li>
  )
}
