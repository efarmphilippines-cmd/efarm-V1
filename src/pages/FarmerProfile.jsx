import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { fetchFarmerPublicProfile, farmArea, yearsLabel } from '../lib/farmer'
import { fetchMarketplaceProducts } from '../lib/products'
import { formatDate } from '../lib/orders'
import { farmerBadges } from '../lib/profiles'
import FarmerAvatar from '../components/FarmerAvatar'
import ProductCard from '../components/ProductCard'
import { Icon } from '../components/FarmerNav'
import { RatingLine } from '../components/Reviews'
import { fetchFarmerSummary } from '../lib/reviews'
import '../components/ConsumerForms.css'
import '../components/FarmerPages.css'
import './Products.css'

// Public farmer profile — /farmers/view?id=<farmer id>. Anyone can open it.
// Data comes from farmer_public_profile() (approved farmers only, public fields only: no email,
// phone or home address; age only if the farmer chose to show it) and the farmer's active products.
// Sections the farmer has not filled in are simply left out — nothing is made up.
export default function FarmerProfile() {
  const [searchParams] = useSearchParams()
  const id = searchParams.get('id') || ''
  const [farmer, setFarmer] = useState(null)
  const [products, setProducts] = useState([])
  const [state, setState] = useState('loading')
  const [rating, setRating] = useState(null)

  useEffect(() => {
    let cancelled = false
    setState('loading')
    Promise.all([fetchFarmerPublicProfile(id), fetchMarketplaceProducts().catch(() => []), fetchFarmerSummary(id).catch(() => null)])
      .then(([profile, all, stars]) => {
        if (cancelled) return
        setFarmer(profile)
        setRating(stars)
        setProducts(profile ? all.filter((p) => p.farmerId === profile.user_id) : [])
        setState(profile ? 'ready' : 'missing')
      })
      .catch(() => !cancelled && setState('error'))
    return () => {
      cancelled = true
    }
  }, [id])

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading farmer profile…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">This farmer profile could not be loaded right now.</p></div>
  if (state === 'missing') {
    return (
      <div className="cf-page">
        <div className="cf-shell pf">
          <div className="cf-card od-missing">
            <h1>Farmer not found</h1>
            <p>This farmer profile is not available.</p>
            <Link to="/farmers" className="cf-btn cf-btn--primary">See all farmers</Link>
          </div>
        </div>
      </div>
    )
  }

  const area = farmArea(farmer)
  const facts = [
    farmer.years_farming != null && { icon: 'sprout', label: 'Experience', value: yearsLabel(farmer.years_farming) },
    area && { icon: 'pin', label: 'Farm location', value: area },
    farmer.farm_location && { icon: 'leaf', label: 'Farm details', value: farmer.farm_location },
    farmer.age != null && { icon: 'user', label: 'Age', value: `${farmer.age} years old` },
    farmer.member_since && { icon: 'calendar', label: 'On eFarm since', value: formatDate(farmer.member_since.slice(0, 10)) },
  ].filter(Boolean)

  return (
    <div className="cf-page">
      <div className="cf-shell pf">
        <Link to="/farmers" className="dp__back">← All farmers</Link>

        <header className="cf-card pf-head">
          <FarmerAvatar farmer={farmer} className="pf-head__photo" />
          <div className="pf-head__text">
            <h1>{farmer.full_name}</h1>
            {farmer.farm_name && <p className="pf-head__farm">{farmer.farm_name}</p>}
            {area && <p className="pf-head__area"><Icon name="pin" size={14} /> {area}</p>}
            {rating?.review_count > 0 && <p className="pf-head__rating"><RatingLine summary={rating} /> <span>across all products</span></p>}
            <ul className="pf-badges">
              {farmerBadges(farmer).map((badge) => (
                <li key={badge} className={badge === 'Verified' ? 'pf-badge pf-badge--ok' : 'pf-badge'}>{badge === 'Verified' ? '✓ Verified by eFarm' : badge}</li>
              ))}
            </ul>
          </div>
          {products.length > 0 && <a href="#pf-products" className="cf-btn cf-btn--primary pf-head__cta" onClick={(e) => { e.preventDefault(); document.getElementById('pf-products')?.scrollIntoView() }}>View products ({products.length})</a>}
        </header>

        <div className="pf-grid">
          <div className="pf-main">
            {farmer.bio && (
              <section className="cf-card pf-section" aria-labelledby="pf-about">
                <h2 id="pf-about">About me</h2>
                <p className="pf-bio">{farmer.bio}</p>
              </section>
            )}

            {farmer.crops.length > 0 && (
              <section className="cf-card pf-section" aria-labelledby="pf-crops">
                <h2 id="pf-crops">Crops I grow</h2>
                <ul className="pf-crops">
                  {farmer.crops.map((crop) => (
                    <li key={crop.crop_name} className="pf-crop">
                      <span className="pf-crop__icon" aria-hidden="true"><Icon name="leaf" size={15} /></span>
                      <div>
                        <strong>{crop.crop_name}</strong>
                        {crop.description && <p>{crop.description}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="cf-hint">What is available to order right now is listed under Products.</p>
              </section>
            )}

            {!farmer.bio && farmer.crops.length === 0 && (
              <section className="cf-card pf-section">
                <p className="acc-missing">{farmer.full_name.split(' ')[0]} has not added an introduction yet.</p>
              </section>
            )}
          </div>

          {facts.length > 0 && (
            <aside className="cf-card pf-section pf-facts" aria-labelledby="pf-details">
              <h2 id="pf-details">Farmer details</h2>
              <dl>
                {facts.map((f) => (
                  <div key={f.label}>
                    <dt><Icon name={f.icon} size={14} /> {f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
              <Link to="/contact" className="cf-link pf-contact">Contact via eFarm</Link>
            </aside>
          )}
        </div>

        <section className="pf-products" id="pf-products" aria-labelledby="pf-products-title">
          <div className="pf-products__head">
            <h2 id="pf-products-title">Products from {farmer.farm_name || farmer.full_name}</h2>
            {products.length > 0 && <Link to={`/products?farmer=${farmer.user_id}`} className="cf-link">Open in Products</Link>}
          </div>
          {products.length === 0 ? (
            <p className="cf-card pf-section acc-missing">No products available right now.</p>
          ) : (
            <ul className="product-grid">
              {products.map((product) => (
                <li key={product.id}><ProductCard product={product} /></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
