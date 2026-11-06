import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Product ratings and reviews (needs supabase/17_product_reviews.sql).
//  * Everyone reads VISIBLE reviews through the public views (no buyer IDs, no order numbers).
//  * A buyer reads their own reviews (also hidden ones, with eFarm's reason) from product_reviews.
//  * Writing only goes through submit_review (buyer, completed orders) and admin_hide_review (admins).

const PUBLIC_COLUMNS = 'review_id, product_id, farmer_id, reviewer_name, rating, quality_rating, packaging_rating, experience_rating, comment, created_at, updated_at'
const OWN_COLUMNS = `${PUBLIC_COLUMNS}, order_item_id, order_id, is_hidden, hidden_reason, hidden_at`
// experience_rating ("Overall experience") is in PUBLIC_COLUMNS since SQL 18
export const EDIT_DAYS = 30

export async function fetchProductReviews(productId) {
  const { data, error } = await supabase.from('public_reviews').select(PUBLIC_COLUMNS).eq('product_id', productId).order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export async function fetchProductSummary(productId) {
  const { data, error } = await supabase.from('product_rating_summary').select('*').eq('product_id', productId).maybeSingle()
  if (error) throw error
  return data
}

export async function fetchFarmerSummary(farmerId) {
  const { data, error } = await supabase.from('farmer_rating_summary').select('review_count, avg_rating').eq('farmer_id', farmerId).maybeSingle()
  if (error) throw error
  return data
}

// All product averages, loaded once per page visit and shared by every product card
let summariesPromise = null
export function loadAllSummaries(refresh = false) {
  if (!summariesPromise || refresh) {
    summariesPromise = supabase.from('product_rating_summary').select('product_id, review_count, avg_rating')
      .then(({ data, error }) => (error ? {} : Object.fromEntries((data || []).map((r) => [r.product_id, r]))))
      .catch(() => ({}))
  }
  return summariesPromise
}

export function useProductRating(productId) {
  const [rating, setRating] = useState(null)
  useEffect(() => {
    let live = true
    loadAllSummaries().then((all) => live && setRating(all[productId] ?? null))
    return () => { live = false }
  }, [productId])
  return rating
}

// The logged-in buyer's own reviews (optionally for one order)
export async function fetchMyReviews(buyerId, orderId) {
  let q = supabase.from('product_reviews').select(OWN_COLUMNS).eq('buyer_id', buyerId)
  if (orderId) q = q.eq('order_id', orderId)
  const { data, error } = await q
  if (error) throw error
  return data || []
}

export async function submitReview({ orderItemId, rating, quality, packaging, experience, comment }) {
  const { data, error } = await supabase.rpc('submit_review', {
    p_order_item_id: orderItemId, p_rating: rating, p_quality: quality || null, p_packaging: packaging || null, p_comment: comment?.trim() || null, p_experience: experience || null, // p_experience: SQL 18
  })
  if (error) throw error
  loadAllSummaries(true)
  return data
}

export function checkReview({ rating, comment }) {
  const errors = {}
  if (!rating) errors.rating = 'Choose 1 to 5 stars.'
  if ((comment || '').trim().length > 1000) errors.comment = 'The comment can be at most 1000 characters.'
  return errors
}

export const canEdit = (review, now = Date.now()) => review && !review.is_hidden && now - new Date(review.created_at).getTime() < EDIT_DAYS * 864e5

// ---------- admins ----------
export async function fetchAllReviews() {
  const { data, error } = await supabase.from('product_reviews')
    .select(`${OWN_COLUMNS}, buyer_id, hidden_by, products(product_name), farmer:profiles!product_reviews_farmer_id_fkey(full_name, farm_name)`)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data || []
}

export async function hideReview(reviewId, hidden, reason) {
  const { error } = await supabase.rpc('admin_hide_review', { p_review_id: reviewId, p_hidden: hidden, p_reason: reason?.trim() || null })
  if (error) throw error
  loadAllSummaries(true)
}

export const STAR_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']
