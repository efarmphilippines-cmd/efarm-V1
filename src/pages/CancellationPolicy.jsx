import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import PolicyText from '../components/PolicyText'
import { fetchSiteText, formatDate } from '../lib/orders'
import '../components/ConsumerPages.css'
import './CancellationPolicy.css'

// Cancellation Policy (public) — /policy/cancellation. The text is kept in the database (site_content)
// so an eFarm admin can update it without changing the code (Admin › Account Settings).
export default function CancellationPolicy() {
  const [policy, setPolicy] = useState(null)
  const [state, setState] = useState('loading')

  useEffect(() => {
    fetchSiteText().then((row) => { setPolicy(row); setState(row ? 'ready' : 'missing') }).catch(() => setState('error'))
  }, [])

  return (
    <div className="cf-page">
      <div className="cf-shell policy">
        <article className="cf-card policy__card">
          <p className="policy__kicker">eFarm</p>
          <h1>{policy?.title || 'Cancellation Policy'}</h1>
          {state === 'loading' && <p>Loading…</p>}
          {state === 'error' && <p>The policy could not be loaded. Please refresh the page.</p>}
          {state === 'missing' && <p>The policy is not available yet.</p>}
          {state === 'ready' && (
            <>
              <PolicyText body={policy.body} headingLevel={2} />
              <p className="policy__meta">Version {policy.version} · updated {formatDate(policy.updated_at)}</p>
            </>
          )}
          <Link to="/orders" className="cf-link">Go to My Orders</Link>
        </article>
      </div>
    </div>
  )
}
