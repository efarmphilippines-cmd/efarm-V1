import { supabase } from './supabase'

// Admin changes to accounts and stock. The database decides if they are allowed:
// only admins may change roles or account status (protect_profile_fields trigger),
// and an admin can never downgrade their own account.
// .select() returns the changed rows, so a change the database silently refused is reported.

async function updateProfile(userId, changes) {
  const { data, error } = await supabase.from('profiles').update(changes).eq('user_id', userId).select('user_id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('The database did not allow this change.')
}

export function setAccountStatus(userId, status) {
  return updateProfile(userId, { account_status: status })
}

// Gives admin access to an EXISTING account, or takes it back (the account becomes a buyer again)
export function setAdminRole(userId, makeAdmin) {
  return updateProfile(userId, makeAdmin ? { user_role: 'admin', account_status: 'active' } : { user_role: 'buyer' })
}

export async function setStock(productId, stock) {
  const { data, error } = await supabase.from('products').update({ stock }).eq('product_id', productId).select('product_id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('The database did not allow this change.')
}

export const ACCOUNT_LABEL = { active: 'Active', pending: 'Waiting for approval', rejected: 'Not approved', suspended: 'Deactivated', deleted: 'Deleted' }
