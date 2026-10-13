import { supabase } from './supabase'

// Profile photos and the public list of approved farmers.

const AVATAR_BUCKET = 'avatars'
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024 // 2 MB, same limit as the bucket

// Approved farmers, public fields only (no email or phone). Farmers with a photo come first.
export async function fetchFarmers() {
  const { data, error } = await supabase.rpc('farmer_directory')
  if (error) throw error
  return data
}

export function checkAvatar(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Use a JPG, PNG or WEBP photo.'
  if (file.size > AVATAR_MAX_BYTES) return 'The photo must be 2 MB or smaller.'
  return ''
}

// Uploads a new photo into the user's own folder and returns its public web address
export async function uploadAvatar(userId, file) {
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type]
  const path = `${userId}/${Date.now()}.${extension}`
  const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl
}

export async function removeAvatar(publicUrl) {
  const marker = `/${AVATAR_BUCKET}/`
  if (!publicUrl || !publicUrl.includes(marker)) return
  await supabase.storage.from(AVATAR_BUCKET).remove([decodeURIComponent(publicUrl.split(marker)[1])])
}

// Badges shown on farmer cards. Only facts we actually have:
//   Verified = the account was approved by an eFarm admin
//   Veteran Farmer = 20 or more years of farming (as entered by the farmer)
export function farmerBadges(farmer) {
  const badges = ['Verified']
  if ((farmer.years_farming ?? 0) >= 20) badges.push('Veteran Farmer')
  return badges
}
