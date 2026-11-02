import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import ProductCard from '../components/ProductCard'
import PriceChart from '../components/PriceChart'
import WhyChoose from '../components/WhyChoose'
import { CROPS, BENEFITS } from '../data/products'
import { fetchMarketplaceProducts } from '../lib/products'
import { useFarmers } from '../lib/useFarmers'
import { fetchMarketPrices, latestFor, suggestionFrom, chartPoints } from '../lib/marketPrices'
import { formatDate } from '../lib/orders'
import { isSupabaseConfigured } from '../lib/supabase'
import { peso } from '../lib/pricing'
import './Products.css'

// Products page. Figma frame: Products (node 128:277), refreshed for the UI update.
// Full-width sections alternate: photo, sage, photo, sage, photo, sage.
// Reads ?category=palay and ?q=word from the address bar, so links from Home and the header search work.
// The farmer and "in stock" filters and the sort order live on this page only.
const PAGE_SIZE = 12

// Photo tiles for "shop by crop" (pictures already in /public/images/products)
const CROP_TILES = [
  { slug: 'all', name: 'All Products', local: '', photo: '/images/products/hero-basket.jpg' },
  { slug: 'palay', name: 'Rice', local: 'Palay', photo: '/images/products/rice.jpg' },
  { slug: 'mais', name: 'Corn', local: 'Mais', photo: '/images/products/corn.jpg' },
  { slug: 'monggo', name: 'Mung Beans', local: 'Monggo', photo: '/images/products/mungbeans.jpg' },
  { slug: 'mani', name: 'Peanuts', local: 'Mani', photo: '/images/products/peanuts.jpg' },
]

export default function Products() {
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get('category') || 'all'
  const query = (searchParams.get('q') || '').trim().toLowerCase()
  const [period, setPeriod] = useState('weekly')
  const [sort, setSort] = useState('newest')
  const [searchText, setSearchText] = useState(searchParams.get('q') || '')
  const [farmerIds, setFarmerIds] = useState([]) // chosen farmers (empty = all farmers)
  const [inStockOnly, setInStockOnly] = useState(false)
  const [shown, setShown] = useState(PAGE_SIZE) // "Load more" shows PAGE_SIZE more each time
  const [filtersOpen, setFiltersOpen] = useState(false) // phone/tablet filter panel
  const { farmers: directory } = useFarmers() // approved farmers, for the Farmer filter names

  // "View Products" on the Farmers page opens /products?farmer=<id>: pick that farmer and jump to the list
  const urlFarmer = searchParams.get('farmer') || ''
  useEffect(() => {
    if (!urlFarmer) return
    setFarmerIds([urlFarmer])
    const timer = setTimeout(() => document.getElementById('our-products')?.scrollIntoView(), 50)
    return () => clearTimeout(timer)
  }, [urlFarmer])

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

  // ---------- Filtering (all in the browser; the database query is unchanged) ----------
  const matchesSearch = (p) => !query || `${p.name} ${p.cropName} ${p.farmName}`.toLowerCase().includes(query)
  const matchesFarmer = (p) => farmerIds.length === 0 || farmerIds.includes(p.farmerId)
  const matchesStock = (p) => !inStockOnly || p.stock > 0
  const matchesCrop = (p) => category === 'all' || p.crop === category

  const visible = products.filter((p) => matchesCrop(p) && matchesSearch(p) && matchesFarmer(p) && matchesStock(p))
  // Sorting happens on this page only; "Newest" is the order the database returns
  const sorted = [...visible]
  if (sort === 'price-low') sorted.sort((a, b) => a.finalPrice - b.finalPrice)
  if (sort === 'price-high') sorted.sort((a, b) => b.finalPrice - a.finalPrice)
  if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name))
  const normal = sorted.filter((p) => p.condition === 'Normal')
  const ugly = sorted.filter((p) => p.condition === 'Ugly')
  const normalShown = normal.slice(0, shown)

  // Numbers next to each filter option: how many regular products it would show
  const regular = products.filter((p) => p.condition === 'Normal')
  const cropCount = (slug) => regular.filter((p) => (slug === 'all' || p.crop === slug) && matchesSearch(p) && matchesFarmer(p) && matchesStock(p)).length
  // Farmer list: every approved farmer (from the farmer directory), plus anyone found on a product
  const farmerNames = new Map(directory.map((f) => [f.user_id, f.farm_name || f.full_name]))
  products.forEach((p) => !farmerNames.has(p.farmerId) && farmerNames.set(p.farmerId, p.farmName || 'Farmer'))
  const farmers = [...farmerNames.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const farmerCount = (id) => regular.filter((p) => p.farmerId === id && matchesCrop(p) && matchesSearch(p) && matchesStock(p)).length
  const inStockCount = regular.filter((p) => p.stock > 0 && matchesCrop(p) && matchesSearch(p) && matchesFarmer(p)).length

  // Show the first page again whenever a filter or the sort order changes
  const filterKey = `${category}|${query}|${farmerIds.join(',')}|${inStockOnly}|${sort}`
  useEffect(() => {
    setShown(PAGE_SIZE)
  }, [filterKey])

  // Phone filter panel: Escape closes it, and the page behind it does not scroll
  useEffect(() => {
    if (!filtersOpen) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(event) {
      if (event.key === 'Escape') setFiltersOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = before
      document.removeEventListener('keydown', onKey)
    }
  }, [filtersOpen])

  function toggleFarmer(id) {
    setFarmerIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))
  }

  function clearAll() {
    const next = new URLSearchParams(searchParams)
    next.delete('category')
    next.delete('q')
    next.delete('farmer')
    setSearchParams(next)
    setFarmerIds([])
    setInStockOnly(false)
  }

  // The chips above the grid: every active filter, each with its own ✕
  const activeFilters = [
    category !== 'all' && { key: 'crop', label: CROPS.find((c) => c.slug === category)?.name ?? category, remove: () => chooseCategory('all') },
    query && { key: 'q', label: `“${searchParams.get('q')}”`, remove: clearSearch },
    ...farmerIds.map((id) => ({ key: `f-${id}`, label: farmers.find((f) => f.id === id)?.name ?? 'Farmer', remove: () => toggleFarmer(id) })),
    inStockOnly && { key: 'stock', label: 'In stock', remove: () => setInStockOnly(false) },
  ].filter(Boolean)

  // Pricing Advisor uses the chosen crop (Rice when "All Products" is selected)
  const chartCrop = category === 'all' ? 'palay' : category
  const cropName = CROPS.find((c) => c.slug === chartCrop)?.name ?? chartCrop
  const latest = latestFor(marketRows, { slug: chartCrop })
  const advice = suggestionFrom(latest)
  const points = chartPoints(marketRows, chartCrop, period)

  return (
    <div className="products-page">
      {/* 1. PHOTO: full-width hero, harvest photo as the background */}
      <section className="products-hero blend-bottom">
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
      </section>

      {/* 2. SAGE: Our Products — filter sidebar (a slide-in panel on phones) + toolbar + product grid */}
      <section className={filtersOpen ? 'products-band products-band--sage our-products ag-pattern is-filtering' : 'products-band products-band--sage our-products ag-pattern'} id="our-products">
        <div className="products-wrap">
          <div className="products-head">
            <div>
              <h2>Our Products</h2>
              <p>Fresh palay, mais, monggo and mani from local farmers.</p>
            </div>
          </div>

          {/* Shop by crop: photo tiles (the crop filter; the selected crop has a green frame and a check) */}
          <nav className="crop-tiles" aria-label="Filter by crop">
            {CROP_TILES.map((tile) => {
              const active = category === tile.slug
              const count = cropCount(tile.slug)
              return (
                <button
                  key={tile.slug}
                  type="button"
                  className={active ? 'crop-tile is-active' : 'crop-tile'}
                  aria-pressed={active}
                  onClick={() => chooseCategory(tile.slug)}
                >
                  <img src={tile.photo} alt="" className="crop-tile__photo" loading="lazy" />
                  <span className="crop-tile__shade" aria-hidden="true" />
                  {active && (
                    <span className="crop-tile__check" aria-hidden="true">
                      <svg width="14" height="14" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </span>
                  )}
                  <span className="crop-tile__text">
                    <span className="crop-tile__name">{tile.name}</span>
                    <span className="crop-tile__sub">
                      {tile.local ? `${tile.local} · ` : ''}{status === 'ready' ? `${count} ${count === 1 ? 'product' : 'products'}` : 'Fresh from local farms'}
                    </span>
                  </span>
                </button>
              )
            })}
          </nav>

          <div className="shop">
            {/* Filters: a sidebar on large screens; a panel that slides in on phones and tablets */}
            <div className={filtersOpen ? 'shop-filters-backdrop is-open' : 'shop-filters-backdrop'} onClick={() => setFiltersOpen(false)} aria-hidden="true" />
            <aside className={filtersOpen ? 'shop-filters is-open' : 'shop-filters'} id="shop-filters" aria-label="Product filters">
              <div className="shop-filters__top">
                <h3>Filters</h3>
                <button type="button" className="shop-filters__close" onClick={() => setFiltersOpen(false)} aria-label="Close filters">✕</button>
              </div>

              <form className="products-search" role="search" onSubmit={(event) => { submitSearch(event); setFiltersOpen(false) }}>
                <label htmlFor="products-search" className="sr-only">Search products, crops or farms</label>
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.6-3.6" />
                </svg>
                <input
                  id="products-search"
                  type="search"
                  placeholder="Search products or farms"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                />
                <button type="submit" className="products-search__go">Go</button>
              </form>

              <fieldset className="filter-group">
                <legend>Availability</legend>
                <label className="filter-check">
                  <input type="checkbox" checked={inStockOnly} onChange={(event) => setInStockOnly(event.target.checked)} />
                  <span>In stock only</span>
                  <span className="filter-check__count">{inStockCount}</span>
                </label>
              </fieldset>

              {farmers.length > 0 && (
                <fieldset className="filter-group">
                  <legend>Farmer</legend>
                  {farmers.map((farmer) => (
                    <label key={farmer.id} className="filter-check">
                      <input type="checkbox" checked={farmerIds.includes(farmer.id)} onChange={() => toggleFarmer(farmer.id)} />
                      <span>{farmer.name}</span>
                      <span className="filter-check__count">{farmerCount(farmer.id)}</span>
                    </label>
                  ))}
                </fieldset>
              )}

              <div className="shop-filters__footer">
                {activeFilters.length > 0 && (
                  <button type="button" className="btn products-btn products-btn--secondary" onClick={clearAll}>Clear all</button>
                )}
                <button type="button" className="btn products-btn products-btn--primary shop-filters__done" onClick={() => setFiltersOpen(false)}>
                  Show {normal.length} {normal.length === 1 ? 'product' : 'products'}
                </button>
              </div>
            </aside>

            <div className="shop-main">
              <div className="shop-toolbar">
                <button
                  type="button"
                  className="shop-toolbar__filters"
                  onClick={() => setFiltersOpen(true)}
                  aria-expanded={filtersOpen}
                  aria-controls="shop-filters"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 6h16M7 12h10M10 18h4" />
                  </svg>
                  Filters{activeFilters.length > 0 ? ` (${activeFilters.length})` : ''}
                </button>
                <p className="shop-toolbar__count" aria-live="polite">
                  {status === 'ready'
                    ? `${normal.length} ${normal.length === 1 ? 'product' : 'products'}`
                    : status === 'loading' ? 'Loading…' : ''}
                </p>
                <label className="products-sort">
                  <span>Sort by</span>
                  <select value={sort} onChange={(event) => setSort(event.target.value)}>
                    <option value="newest">Newest</option>
                    <option value="price-low">Price: low to high</option>
                    <option value="price-high">Price: high to low</option>
                    <option value="name">Name: A to Z</option>
                  </select>
                </label>
              </div>

              {activeFilters.length > 0 && (
                <div className="active-filters" aria-label="Active filters">
                  {activeFilters.map((filter) => (
                    <button key={filter.key} type="button" className="active-filters__chip" onClick={filter.remove} aria-label={`Remove filter ${filter.label}`}>
                      {filter.label} <span aria-hidden="true">✕</span>
                    </button>
                  ))}
                  <button type="button" className="active-filters__clear" onClick={clearAll}>Clear all</button>
                </div>
              )}

              {status === 'loading' && <p className="empty-state">Loading products…</p>}
              {status === 'error' && <p className="empty-state">Products could not be loaded right now. Please refresh the page. ({loadError})</p>}
              {status === 'ready' && (normal.length > 0 ? (
                <>
                  <ul className="product-grid">
                    {normalShown.map((product) => (
                      <li key={product.id}><ProductCard product={product} /></li>
                    ))}
                  </ul>
                  <div className="shop-more">
                    <p>Showing {normalShown.length} of {normal.length}</p>
                    {normalShown.length < normal.length && (
                      <button type="button" className="btn products-btn products-btn--secondary" onClick={() => setShown((n) => n + PAGE_SIZE)}>
                        Load more products
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className="empty-state">
                  {products.length === 0
                    ? 'No products are listed yet. Approved farmers will add their harvest here soon.'
                    : 'No products match your filter. Try “All Products”.'}
                  {products.length > 0 && activeFilters.length > 0 && (
                    <button type="button" onClick={clearAll}>Clear all filters</button>
                  )}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. PHOTO: Ugly Produce Selection banner */}
      <section className="ugly-banner blend-both">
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
      <section className="products-band products-band--sage-alt ugly-products ag-pattern ag-pattern--alt" id="ugly-products">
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
      <section className="pricing blend-both" id="price-trends">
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
      <section className="products-band products-band--sage products-why ag-pattern">
        <div className="products-wrap">
          <WhyChoose title="Why Buy from eFarm?" plain />
        </div>
      </section>
    </div>
  )
}
