import { useEffect, useState } from 'react'
import { fetchFarmers } from './profiles'
import { isSupabaseConfigured } from './supabase'

// Loads the approved farmers once per page. state: 'loading' | 'ready' | 'error'
export function useFarmers() {
  const [result, setResult] = useState({ state: isSupabaseConfigured ? 'loading' : 'error', farmers: [] })
  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false
    fetchFarmers()
      .then((farmers) => !cancelled && setResult({ state: 'ready', farmers }))
      .catch(() => !cancelled && setResult({ state: 'error', farmers: [] }))
    return () => {
      cancelled = true
    }
  }, [])
  return result
}
