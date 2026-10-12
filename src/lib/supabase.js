import { createClient } from '@supabase/supabase-js'

// The ONE place the website connects to Supabase. Every page imports `supabase` from here.
//
// The two values come from the file .env.local (never typed into the code, never sent to GitHub):
//   VITE_SUPABASE_URL       = your Project URL
//   VITE_SUPABASE_ANON_KEY  = your PUBLISHABLE key (or the legacy "anon public" key)
// These two are meant to be public: Row Level Security in the database protects the data.
// NEVER put the secret / service_role key here. It would let anyone skip all security rules.
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Safety check: stop immediately if someone pastes a secret key by mistake
function looksSecret(value) {
  if (!value) return false
  if (value.startsWith('sb_secret_')) return true
  // Legacy keys are JWTs: the middle part says which role the key has
  try {
    const payload = JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return payload.role === 'service_role'
  } catch {
    return false
  }
}

if (looksSecret(key)) {
  throw new Error(
    'STOP: .env.local contains a SECRET Supabase key. Replace it with the publishable (anon) key, ' +
      'then go to Supabase > Project Settings > API Keys and roll (replace) the secret key.',
  )
}

export const isSupabaseConfigured = Boolean(url && key)

if (!isSupabaseConfigured) {
  console.error('Supabase is not set up: .env.local is missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.')
}

export const supabase = isSupabaseConfigured ? createClient(url, key) : null

// Which kind of key is in use (shown on the connection check page; never the key itself)
export function keyKind() {
  if (!key) return 'missing'
  if (key.startsWith('sb_publishable_')) return 'publishable key'
  return 'legacy anon key'
}
