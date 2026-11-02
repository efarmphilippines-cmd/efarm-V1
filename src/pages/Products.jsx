import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import ProductCard from '../components/ProductCard'
import PriceChart from '../components/PriceChart'
import WhyChoose from '../components/WhyChoose'
import { CROPS, BENEFITS } from '../data/products'
import { fetchMarketplaceProducts } from '../lib/products'
import { fetchMarketPrices, latestFor, suggestionFrom, chartPoints } from '../lib/marketPrices'
import { formatDate } from '../lib/orders'
import { isSupabaseConfigured } from '../lib/supabase'
import { peso } from '../lib/pricing'
import './Products.css'

// Products page. Figma frame: Products (node 128:277), refreshed for the UI update.
// Full-width sections alternate: photo, sage, photo, sage, photo, sage.
// Reads ?category=palay and ?q=word from the address bar, so links from Home and the header search work.
export default function Products() {
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get('category') || 'all'
  const query = (searchParams.get('q') || '').trim().toLowerCase()
  const [period, setPeriod] = useState('weekly')
  const [sort, setSort] = useState('newest')
  const [searchText, setSearchText] = useState(searchParams.get('q') || '')

  // Keep the page's search box in step with the address bar (e.g. after a header search)
  const urlQuery = searchParams.get('q') || ''
  useEffect(() => {
    setSearchText(urlQuery)
  }, [urlQuery])

  // Real products from the database (active products of approved farmers)
  const [products, setProducts] = useState([])
  const [status, setStatus] = useState(isSupabaseConfigured ? 'loading' : 'error')
  const [loadError, setLoadError] = useState(isSupabaseConfigured ? '' : 'The website is not connected to the database.')

  // Market prices entered by the Admin (with source) for the Pricing Advisor
  const [marketRows, setMarketRows] = useState([])
  const [marketState, setMarketState] = useState(isSupabaseConfigured ? 'loading' : 'error')

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false
    fetchMarketPrices()
      .then((rows) => {
        if (cancelled) return
        setMarketRows(rows)
        setMarketState('ready')
      })
      .catch(() => !cancelled && setMarketState('error'))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false
    fetchMarketplaceProducts()
      .then((rows) => {
        if (cancelled) return
        setProducts(rows)
        setStatus('ready')
      })
      .catch((error) => {
        if (cancelled) return
        setLoadError(error.message)
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [])

  function chooseCategory(slug) {
    const next = new URLSearchParams(searchParams)
    if (slug === 'all') next.delete('category')
    else next.set('category', slug)
    setSearchParams(next)
  }

  function clearSearch() {
    const next = new URLSearchParams(searchParams)
    next.delete('q')
    setSearchParams(next)
  }

  // The search box on this page uses the same ?q= as the header search
  function submitSearch(event) {
    event.preventDefault()
    const text = searchText.trim()
    const next = new URLSearchParams(searchParams)
    if (text) next.set('q', text)
    else next.delete('q')
    setSearchParams(next)
  }

  // Keep only the products that match the chosen crop and the search word
  const visible = products.filter(
    (p) =>
      (category === 'all' || p.crop === category) &&
      (!query || `${p.name} ${p.cropName} ${p.farmName}`.toLowerCase().includes(query)),
  )
  // Sorting happens on this page only; "Newest" is the order the database returns
  const sorted = [...visible]
  if (sort === 'price-low') sorted.sort((a, b) => a.finalPrice - b.finalPrice)
  if (sort === 'price-high') sorted.sort((a, b) => b.finalPrice - a.finalPrice)
  if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name))
  const normal = sorted.filter((p) => p.condition === 'Normal')
  const ugly = sorted.filter((p) => p.condition === 'Ugly')

  // Pricing Advisor uses the chosen crop (Rice when "All Products" is selected)
  const chartCrop = category === 'all' ? 'palay' : category
  const cropName = CROPS.find((c) => c.slug === chartCrop)?.name ?? chartCrop
  const latest = latestFor(marketRows, { slug: chartCrop })
  const advice = suggestionFrom(latest)
  const points = chartPoints(marketRows, chartCrop, period)

  return (
    <div className="products-page">
      {/* 1. PHOTO: hero (leafy background + basket photo), full width */}
      <section className="products-hero">
        <div className="products-hero__text">
          <h1>
            Fresh Products,
            <br />
            Straight from <span>Farmers</span>
          </h1>
          <p>Browse quality farm products directly from trusted farmers through eFarm.</p>
          <div className="products-hero__actions">
            <a href="#our-products" className="btn products-btn products-btn--primary">
              Browse Products <span aria-hidden="true">↓</span>
            </a>
            <Link to="/about" className="btn products-btn products-btn--secondary">
              Learn More <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <div className="products-hero__media">
          <img src="/images/products/hero-basket.jpg" alt="Basket of corn, mung beans, peanuts and palay" className="products-hero__photo" />
        </div>
      </section>

      {/* 2. SAGE: Our Products with crop filter, search and sorting */}
      <section className="products-band products-band--sage our-products" id="our-products">
        <div className="products-wrap">
          <div className="products-head">
            <div>
              <h2>Our Products</h2>
              <p>
                {status === 'ready'
                  ? `${normal.length} ${normal.length === 1 ? 'product' : 'products'} from local farmers`
                  : 'Fresh harvest from local farmers'}
              </p>
            </div>
          </div>

          <div className="products-toolbar">
            <nav className="category-pills" aria-label="Filter by crop">
              <button type="button" className={category === 'all' ? 'pill is-active' : 'pill'} aria-pressed={category === 'all'} onClick={() => chooseCategory('all')}>
                <img src="/images/products/pill-all.png" alt="" />
                All Products
              </button>
              {CROPS.map((crop) => (
                <button
                  key={crop.slug}
                  type="button"
                  className={category === crop.slug ? 'pill is-active' : 'pill'}
                  aria-pressed={category === crop.slug}
                  onClick={() => chooseCategory(crop.slug)}
                >
                  <img src={crop.icon} alt="" />
                  {crop.name}
                </button>
              ))}
            </nav>

            <div className="products-toolbar__tools">
              <form className="products-search" role="search" onSubmit={submitSearch}>
                <label htmlFor="products-search" className="sr-only">Search products, crops or farms</label>
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.6-3.6" />
                </svg>
                <input
                  id="products-search"
                  type="search"
                  placeholder="Search products"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                />
                <button type="submit" className="products-search__go">Search</button>
              </form>
              <label className="products-sort">
                <span className="sr-only">Sort products</span>
                <select value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="newest">Newest</option>
                  <option value="price-low">Price: low to high</option>
                  <option value="price-high">Price: high to low</option>
                  <option value="name">Name: A to Z</option>
                </select>
              </label>
            </div>
          </div>

          {query && (
            <p className="search-status">
              Showing results for “{searchParams.get('q')}”{' '}
              <button type="button" onClick={clearSearch}>Clear search</button>
            </p>
          )}
          {status === 'loading' && <p className="empty-state">Loading products…</p>}
          {status === 'error' && <p className="empty-state">Products could not be loaded right now. Please refresh the page. ({loadError})</p>}
          {status === 'ready' && (normal.length > 0 ? (
            <ul className="product-grid">
              {normal.map((product) => (
                <li key={product.id}><ProductCard product={product} /></li>
              ))}
            </ul>
          ) : (
            <p className="empty-state">
              {products.length === 0
                ? 'No products are listed yet. Approved farmers will add their harvest here soon.'
                : 'No products match your filter. Try “All Products”.'}
            </p>
          ))}
        </div>
      </section>

      {/* 3. PHOTO: Ugly Produce Selection banner */}
      <section className="ugly-banner">
        <div className="products-wrap ugly-banner__inner">
          <div className="ugly-banner__text">
            <h2>Ugly Produce Selection</h2>
            <p>Embracing nature’s flaws to fight food waste. Every imperfect grain and ear of corn saved helps build a more sustainable future.</p>
            <a href="#ugly-products" className="btn products-btn products-btn--primary">
              Explore Now <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
        <div className="ugly-banner__badge">
          <img src="/images/products/badge-basil.png" alt="" />
          <span>Perfect Taste, Imperfect Shape</span>
        </div>
      </section>

      {/* 4. SAGE: Ugly Produce products + benefits */}
      <section className="products-band products-band--sage-alt ugly-products" id="ugly-products">
        <div className="products-wrap">
          <div className="products-head">
            <div>
              <h2>Ugly Produce</h2>
              <p>Imperfect-looking crops, sold at a discount.</p>
            </div>
          </div>
          <div className="ugly-products__panel">
            {status !== 'ready' ? null : ugly.length > 0 ? (
              <ul className="product-grid">
                {ugly.map((product) => (
                  <li key={product.id}><ProductCard product={product} /></li>
                ))}
              </ul>
            ) : (
              <p className="empty-state empty-state--light">No ugly produce matches your filter right now.</p>
            )}
          </div>
          <ul className="benefits">
            {BENEFITS.map((benefit) => (
              <li key={benefit.title}>
                <span className="benefits__icon"><img src={benefit.icon} alt="" /></span>
                <div>
                  <h3>{benefit.title}</h3>
                  <p>{benefit.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 5. PHOTO: Predictive Pricing Advisor (farmers photo behind the price panel) */}
      <section className="pricing" id="price-trends">
        <div className="products-wrap pricing__inner">
          <div className="pricing__intro">
            <h2>Predictive Pricing Advisor</h2>
            <p>Get estimated market prices and future trends to help you buy smarter.</p>
            <a href="#price-chart" className="btn products-btn products-btn--primary">
              View Price Trends <span aria-hidden="true">→</span>
            </a>
          </div>
          <div className="pricing__panel" id="price-chart">
            <div className="pricing__chart">
              <h3>Price Prediction Results: {cropName}</h3>
              {category === 'all' && <p className="pricing__hint">Choose a crop in <a href="#our-products">Our Products</a> to see its prices.</p>}
              {marketState === 'loading' && <p className="empty-state">Loading market prices…</p>}
              {marketState === 'error' && <p className="empty-state">Market prices could not be loaded right now.</p>}
              {marketState === 'ready' && (points.length > 0 ? (
                <PriceChart points={points} period={period} unit={latest.unit} />
              ) : (
                <p className="empty-state">No market prices have been recorded for {cropName} yet. The eFarm admin adds them together with their source.</p>
              ))}
            </div>
            <aside className="pricing__side">
              <label className="sr-only" htmlFor="period">Time period</label>
              <select id="period" className="pricing__select" value={period} onChange={(e) => setPeriod(e.target.value)}>
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
              </select>
              {/* Replaces Figma "Model Accuracy 92%" (decision F1: no AI, no made-up accuracy) */}
              <div className="pricing__card">
                <p className="pricing__card-label">Suggested Price</p>
                <p className="pricing__card-value">{advice ? `${peso(advice.suggested)}/${latest.unit}` : '—'}</p>
              </div>
              <div className="pricing__card">
                <p className="pricing__card-label">Last Updated</p>
                <p className="pricing__card-value pricing__card-value--small">{latest ? formatDate(latest.date_recorded) : 'No data yet'}</p>
              </div>
              <div className="pricing__card pricing__card--tip">
                <img src="/images/products/icon-bulb.png" alt="" width="26" height="26" />
                <p>A guide, not a guarantee: the latest recorded market average, adjusted for demand and supply.</p>
                {advice && (
                  <details>
                    <summary>How is this calculated?</summary>
                    <p>
                      {peso(latest.market_average_price)} latest average × {advice.demandFactor} (demand: {latest.demand_level}) × {advice.supplyFactor} (supply: {latest.supply_level}) = <strong>{peso(advice.suggested)}</strong>
                    </p>
                  </details>
                )}
              </div>
            </aside>
            {latest && (
              <p className={latest.is_demo ? 'sample-note pricing__note' : 'pricing__source'}>
                {latest.is_demo ? 'Demo market data for practice. ' : ''}
                Source: {latest.source} · {latest.location} · recorded {formatDate(latest.date_recorded)}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* 6. SAGE: Why Buy from eFarm? (same light look as Home) */}
      <section className="products-band products-band--sage products-why">
        <div className="products-wrap">
          <WhyChoose title="Why Buy from eFarm?" plain />
        </div>
      </section>
    </div>
  )
}
