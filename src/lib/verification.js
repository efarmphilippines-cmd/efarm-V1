import { supabase } from './supabase'

// Farmer verification with a valid government ID (needs supabase/13_farmer_verification.sql).
// The ID is kept in the PRIVATE bucket 'farmer-ids'. Only the farmer (own file) and admins can open it,
// through links that work for 5 minutes. The database decides who is approved.

export const ID_BUCKET = 'farmer-ids'
export const ID_MAX = 5 * 1024 * 1024
export const ID_TYPES = ['image/jpeg', 'image/png', 'application/pdf']

// pending + no ID yet → 'needs_id'; pending + ID sent → 'pending'; 'active' → approved; 'rejected'
export function verificationState(profile) {
  if (!profile || profile.user_role !== 'farmer') return null
  if (profile.account_status === 'active') return 'approved'
  if (profile.account_status === 'rejected') return 'rejected'
  if (profile.account_status === 'pending') return profile.id_submitted_at ? 'pending' : 'needs_id'
  return profile.account_status // suspended / deleted
}

export const VERIFY_LABEL = {
  needs_id: 'Valid ID needed',
  pending: 'Pending Verification',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Deactivated',
  deleted: 'Deleted',
}

export function checkIdFile(file) {
  if (!ID_TYPES.includes(file.type)) return 'Upload a JPG, PNG or PDF file of your valid ID.'
  if (file.size > ID_MAX) return 'The file must be 5 MB or smaller. Take a closer photo or save the PDF smaller.'
  return ''
}

export async function uploadId(userId, file) {
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }[file.type]
  const path = `${userId}/id-${Date.now()}.${extension}`
  const { error } = await supabase.storage.from(ID_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}

export async function removeIdDraft(path) {
  if (path) await supabase.storage.from(ID_BUCKET).remove([path])
}

export async function submitVerification(path, type) {
  const { error } = await supabase.rpc('submit_verification', { p_path: path, p_type: type })
  if (error) throw error
}

// Short-lived link (5 minutes) to look at an ID
export async function idLink(path) {
  const { data, error } = await supabase.storage.from(ID_BUCKET).createSignedUrl(path, 300)
  if (error) throw error
  return data?.signedUrl || ''
}

// Admins: every opened ID is recorded in the audit log
export async function adminOpenId(farmer) {
  const { error } = await supabase.rpc('log_id_view', { p_farmer: farmer.user_id })
  if (error) throw error
  return idLink(farmer.id_document_path)
}

export async function reviewFarmer(farmerId, approve, reason) {
  const { error } = await supabase.rpc('admin_review_farmer', { p_farmer: farmerId, p_approve: approve, p_reason: reason?.trim() || null })
  if (error) throw error
}

export function checkRejectReason(value) {
  const v = value.trim()
  if (v.length < 5) return 'Tell the farmer what to fix (at least 5 characters).'
  if (v.length > 300) return 'Keep the reason under 300 characters.'
  return ''
}
