import { supabase } from './supabase'
import { removeAvatar } from './profiles'
import { removeProductImage } from './products'

// Admin account management (needs supabase/10_admin_accounts.sql).
// The DATABASE functions do the real work and the real checks (admin only, never yourself,
// consumer/farmer accounts only, typed email must match, no open orders for deletion).
// The website never holds a secret key: it just calls them as the logged-in admin.

export async function setAccountActive(userId, active, reason) {
  const { data, error } = await supabase.rpc('admin_set_account_active', { p_user: userId, p_active: active, p_reason: reason?.trim() || null })
  if (error) throw error
  return data
}

// Returns { mode: 'deleted' | 'anonymized', files: [...] } and removes the returned photos from Storage
export async function deleteAccount(userId, confirmEmail, reason) {
  const { data, error } = await supabase.rpc('admin_delete_account', { p_user: userId, p_confirm_email: confirmEmail, p_reason: reason?.trim() || null })
  if (error) throw error
  const result = typeof data === 'string' ? JSON.parse(data) : data
  for (const url of result?.files ?? []) {
    try {
      if (url.includes('/avatars/')) await removeAvatar(url)
      else await removeProductImage(url)
    } catch {
      // a photo that cannot be removed does not undo the deletion
    }
  }
  return result
}

export async function fetchAuditLog(limit = 50) {
  const { data, error } = await supabase
    .from('admin_audit_log')
    .select('log_id, admin_id, admin_name, action, target_id, target_role, target_name, reason, created_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function fetchCropsOf(farmerId) {
  const { data, error } = await supabase.from('farmer_crops').select('crop_id, crop_name, description, sort_order').eq('farmer_id', farmerId).order('sort_order')
  if (error) throw error
  return data || []
}

// What an account is connected to (from the admin data already loaded)
export function accountLinks(person, { orders, products }) {
  const id = person.user_id
  const mine = orders.filter((o) => o.buyer_id === id || o.farmer_id === id)
  const open = mine.filter((o) => ['Pending', 'Confirmed', 'Ready', 'OutForDelivery', 'HandedOver'].includes(o.order_status))
  const theirProducts = products.filter((p) => p.user_id === id)
  return {
    orders: mine,
    open,
    completed: mine.filter((o) => o.order_status === 'Completed'),
    products: theirProducts,
    activeProducts: theirProducts.filter((p) => p.is_active),
    hasHistory: mine.length > 0,
  }
}

export const ACTION_LABEL = { deactivated: 'Deactivated', reactivated: 'Reactivated', deleted: 'Deleted', anonymized: 'Deleted (records kept)' }
