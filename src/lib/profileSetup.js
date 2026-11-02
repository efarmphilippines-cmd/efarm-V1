import { hasSavedAddress } from './address'

// Consumers are invited to complete their profile (contact number + delivery address)
// after registering and when they sign in while it is still incomplete.
// "Skip for now" lasts until the browser is closed (sessionStorage), then we ask again.

export function needsProfileSetup(profile) {
  return profile?.user_role === 'buyer' && (!profile.contact_number || !hasSavedAddress(profile))
}

const key = (userId) => `efarm-profile-setup-skipped:${userId}`

export function skipProfileSetup(userId) {
  try {
    sessionStorage.setItem(key(userId), '1')
  } catch {
    // storage blocked: they will simply be asked again next time
  }
}

export function setupSkipped(userId) {
  try {
    return sessionStorage.getItem(key(userId)) === '1'
  } catch {
    return false
  }
}

// Where a consumer goes after signing in: the setup page first if needed
export function afterSignIn(profile, next, home) {
  if (needsProfileSetup(profile) && !setupSkipped(profile.user_id)) {
    return `/account/setup${next ? `?next=${encodeURIComponent(next)}` : ''}`
  }
  return next || home
}
