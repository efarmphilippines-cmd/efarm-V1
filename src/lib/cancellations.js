import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// New cancellation rules (needs supabase/19_cancellation_rules.sql).
// They stay OFF until an admin publishes the reviewed policy (Admin › Account Settings › Cancellation Policy).
// The database checks every rule again; these helpers only decide which buttons to show.

let rulesPromise = null
export function fetchRules(refresh = false) {
  if (!rulesPromise || refresh) {
    rulesPromise = supabase.from('cancellation_rules').select('active, from_policy_version, changed_at').maybeSingle()
      .then(({ data, error }) => (error ? { active: false } : data || { active: false }))
      .catch(() => ({ active: false }))
  }
  return rulesPromise
}

export function useCancellationRules() {
  const [rules, setRules] = useState({ active: false, loaded: false })
  useEffect(() => {
    let live = true
    fetchRules().then((r) => live && setRules({ ...r, loaded: true }))
    return () => { live = false }
  }, [])
  return rules
}

export const CAN_REQUEST = ['Confirmed', 'Ready', 'OutForDelivery']

export async function fetchCancelRequests(orderId) {
  let q = supabase.from('cancellation_requests').select('request_id, order_id, buyer_id, farmer_id, reason, status, reply, decided_at, created_at')
  if (orderId) q = q.eq('order_id', orderId)
  const { data, error } = await q.order('created_at', { ascending: false })
  if (error) throw error
  return (data || []).sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function requestCancellation(orderId, reason) {
  const { data, error } = await supabase.rpc('request_cancellation', { p_order_id: orderId, p_reason: reason.trim() })
  if (error) throw error
  return data
}

export async function decideCancellation(requestId, { approve, reply, amount, reference }) {
  const { error } = await supabase.rpc('decide_cancellation', {
    p_request_id: requestId, p_approve: approve, p_reply: reply?.trim() || null,
    p_refund_amount: amount === '' || amount == null ? null : Number(amount), p_refund_reference: reference?.trim() || null,
  })
  if (error) throw error
}

export async function cancelWithRefund(orderId, { reason, amount, reference }) {
  const { error } = await supabase.rpc('cancel_with_refund', {
    p_order_id: orderId, p_reason: reason.trim(), p_refund_amount: Number(amount), p_refund_reference: reference.trim(),
  })
  if (error) throw error
}

export function checkRefundRecord({ amount, reference }, total) {
  const errors = {}
  const a = Number(amount)
  if (!(a > 0) || a > Number(total)) errors.amount = `Enter the amount returned (more than ₱0, at most ₱${Number(total).toFixed(2)}).`
  if ((reference || '').trim().length < 3) errors.reference = 'Add the GCash reference of the refund, or how the cash was returned.'
  return errors
}

// ---------- admins ----------
export async function fetchPolicyDraft() {
  const { data, error } = await supabase.from('policy_drafts').select('body, updated_at').eq('content_key', 'cancellation_policy').maybeSingle()
  if (error) throw error
  return data
}

export async function savePolicyDraft(body) {
  const { error } = await supabase.rpc('admin_save_policy_draft', { p_body: body })
  if (error) throw error
}

export async function activateRules() {
  const { data, error } = await supabase.rpc('admin_activate_cancellation_rules')
  if (error) throw error
  fetchRules(true)
  return data
}

export async function setRulesActive(active) {
  const { error } = await supabase.rpc('admin_set_cancellation_rules', { p_active: active })
  if (error) throw error
  fetchRules(true)
}
