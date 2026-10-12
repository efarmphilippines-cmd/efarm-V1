import { useEffect, useState } from 'react'
import { supabase, isSupabaseConfigured, keyKind } from '../lib/supabase'
import './ConnectionCheck.css'

// Developer page: /check
// Shows whether the website can talk to Supabase. It reads the 4 crop categories (a real read)
// and tries one write that the security rules MUST block (a visitor adding a category).
// This page only exists while running `npm run dev`; it is left out of the live website.
export default function ConnectionCheck() {
  const [read, setRead] = useState({ state: 'waiting' })
  const [blocked, setBlocked] = useState({ state: 'waiting' })

  useEffect(() => {
    if (!isSupabaseConfigured) return

    supabase
      .from('categories')
      .select('category_id, category_name')
      .order('category_id')
      .then(({ data, error }) => {
        if (error) setRead({ state: 'fail', text: error.message })
        else setRead({ state: 'ok', text: `${data.length} crop categories: ${data.map((c) => c.category_name).join(', ')}` })
      })

    supabase
      .from('categories')
      .insert({ category_name: 'Test', slug: 'test' })
      .then(({ error }) => {
        if (error) setBlocked({ state: 'ok', text: `Blocked as expected (${error.message})` })
        else setBlocked({ state: 'fail', text: 'A logged-out visitor was able to add a category. Tell Claude right away.' })
      })
  }, [])

  const configured = isSupabaseConfigured
    ? { state: 'ok', text: `Project URL and ${keyKind()} found in .env.local` }
    : { state: 'fail', text: 'Missing. Create .env.local (see the steps), then stop and restart npm run dev.' }

  const rows = [
    ['1. Settings file (.env.local)', configured],
    ['2. Read from the database', isSupabaseConfigured ? read : { state: 'fail', text: 'Skipped: fix step 1 first.' }],
    ['3. Security rules block visitors', isSupabaseConfigured ? blocked : { state: 'fail', text: 'Skipped: fix step 1 first.' }],
  ]

  return (
    <section className="check container">
      <h1>Supabase connection check</h1>
      <p className="check__intro">This page is only for your group while building. It does not appear on the live website.</p>
      <table className="check__table">
        <tbody>
          {rows.map(([label, result]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className={`check__result check__result--${result.state}`}>
                {result.state === 'ok' ? 'OK: ' : result.state === 'fail' ? 'PROBLEM: ' : 'Checking… '}
                {result.text}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
