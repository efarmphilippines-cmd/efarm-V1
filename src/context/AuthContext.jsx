import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// Keeps track of who is logged in, for every page.
//   session : the Supabase login (null when logged out)
//   profile : that user's row from the profiles table (role, status, name...)
//   loading : true while we are still checking
const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [sessionChecked, setSessionChecked] = useState(!supabase)
  const [profile, setProfile] = useState(null)
  const [profileUserId, setProfileUserId] = useState(null)

  // 1. Find out if someone is logged in, and listen for log in / log out
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionChecked(true)
    })
    // Only update state here: Supabase asks us not to call other Supabase functions inside this listener
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      setSessionChecked(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id ?? null

  // 2. Load the profile (role and approval status come from the DATABASE, never from the browser)
  useEffect(() => {
    if (!supabase || !userId) return
    let cancelled = false
    supabase
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return
        setProfile(data ?? null)
        setProfileUserId(userId)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const currentProfile = userId && profileUserId === userId ? profile : null
  const loading = !sessionChecked || (Boolean(userId) && profileUserId !== userId)

  async function refreshProfile() {
    if (!supabase || !userId) return null
    const { data } = await supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle()
    setProfile(data ?? null)
    setProfileUserId(userId)
    return data ?? null
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
    setProfileUserId(null)
  }

  const value = { session, user: session?.user ?? null, profile: currentProfile, loading, refreshProfile, signOut }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

// Where each kind of user goes after logging in
export function homeFor(profile) {
  if (!profile) return '/'
  if (profile.user_role === 'admin') return '/admin'
  if (profile.user_role === 'farmer') return ['pending', 'rejected'].includes(profile.account_status) ? '/farmer/verify' : '/farmer'
  return '/products'
}

// Turns Supabase error messages into plain words for the user
export function friendlyAuthError(error) {
  const text = (error?.message || '').toLowerCase()
  if (error?.status === 504 || error?.status === 500 || text.includes('sending confirmation') || text.includes('smtp'))
    return 'We could not send the email right now. Please wait a minute and try again. If it keeps happening, contact eFarm.'
  if (error?.status === 429 || text.includes('rate limit') || text.includes('too many'))
    return 'Too many attempts. Please wait a few minutes, then try again.'
  if (text.includes('invalid login credentials')) return 'Wrong email or password.'
  if (text.includes('banned')) return 'This account has been deactivated. Please contact eFarm for help.'
  if (text.includes('email not confirmed'))
    return 'Please confirm your email first. Open the link we sent to your inbox (check Spam too).'
  if (text.includes('already registered') || text.includes('already been registered'))
    return 'An account with this email already exists. Please log in instead.'
  if (text.includes('password')) return error.message
  if (text.includes('fetch') || text.includes('network'))
    return 'Cannot reach the server. Check your internet connection and try again.'
  return error?.message || 'Something went wrong. Please try again.'
}
