import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { discountedPrice, peso } from '../lib/pricing'
import { fetchMarketPrices } from '../lib/marketPrices'
import { fetchCategories, fetchMyProducts, removeProductImage } from '../lib/products'
import { formatDate } from '../lib/orders'
import ProductForm from '../components/ProductForm'
import ConfirmDialog from '../components/ConfirmDialog'
import FarmerNav, { Icon } from '../components/FarmerNav'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import '../components/FarmerPages.css'

// My Products (farmers only): add, edit, hide and delete your own products.
// The database (RLS) also checks that only APPROVED farmers can add or change products,
// and only their own. The form itself is in components/ProductForm.jsx (unchanged rules, new look).
const VIEWS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'shown', label: 'Shown', test: (p) => p.is_active },
  { key: 'hidden', label: 'Hidden', test: (p) => !p.is_active },
  { key: 'soldout', label: 'Sold out', test: (p) => p.stock === 0 },
]

export default function FarmerProducts() {
  const { profile } = useAuth()
  const approved = profile.account_status === 'active'
  const [searchParams] = useSearchParams()

  const [categories, setCategories] = useState([])
  const [marketRows, setMarketRows] = useState([])
  const [products, setProducts] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState(null)
  const [view, setView] = useState('all')
  const [deleting, setDeleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const formRef = useRef(null)

  const [editing, setEditing] = useState(searchParams.get('new') ? 'new' : null) // null = form closed, 'new' or a product row

  const load = useCallback(async () => {
    try {
      const [cats, mine, prices] = await Promise.all([
        fetchCategories(),
        fetchMyProducts(profile.user_id),
        fetchMarketPrices().catch(() => []), // the form still works without market prices
      ])
      setCategories(cats)
      setMarketRows(prices)
      setProducts(mine)
      setLoadError('')
    } catch (error) {
      setLoadError(error.message)
    }
    setLoaded(true)
  }, [profile.user_id])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (editing !== null) formRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' })
  }, [editing])

  function openForm(row) {
    setEditing(row)
    setNotice(null)
  }

  function saved(message) {
    setEditing(null)
    setNotice({ type: 'ok', text: message })
    load()
  }

  async function toggleActive(row) {
    setNotice(null)
    const { error } = await supabase.from('products').update({ is_active: !row.is_active }).eq('product_id', row.product_id)
    if (error) setNotice({ type: 'error', text: `Could not update: ${error.message}` })
    else {
      setNotice({ type: 'ok', text: row.is_active ? `${row.product_name} is now hidden from buyers.` : `${row.product_name} is visible to buyers again.` })
      load()
    }
  }

  async function handleDelete() {
    const row = deleting
    setBusy(true)
    setNotice(null)
    const { error } = await supabase.from('products').delete().eq('product_id', row.product_id)
    setBusy(false)
    setDeleting(null)
    if (error) {
      // Products that were already ordered are kept for the order records
      const ordered = error.code === '23503' || /foreign key/i.test(error.message)
      setNotice({
        type: 'error',
        text: ordered
          ? `${row.product_name} is part of past orders, so it cannot be deleted. Use "Hide" instead.`
          : `Could not delete: ${error.message}`,
      })
      return
    }
    await removeProductImage(row.image_url)
    setNotice({ type: 'ok', text: `${row.product_name} was deleted.` })
    load()
  }

  if (!approved) {
    return (
      <div className="cf-page fm">
        <div className="cf-shell fm__shell">
          <FarmerNav />
          <header className="fm-head"><div><h1>My Products</h1></div></header>
          <div className="cf-note fm-banner" role="status">
            <strong>Waiting for approval.</strong> You can add products as soon as an eFarm admin approves your farmer account. <Link to="/farmer">Back to dashboard</Link>
          </div>
        </div>
      </div>
    )
  }

  const current = VIEWS.find((v) => v.key === view)
  const shown = products.filter(current.test)

  return (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell">
        <FarmerNav />
        <header className="fm-head">
          <div>
            <h1>My Products</h1>
            <p className="fm-head__lead">Only products marked “Shown” appear to buyers. Stock goes down automatically when buyers order.</p>
          </div>
          {editing === null && (
            <button type="button" className="cf-btn cf-btn--primary fm-head__cta" onClick={() => openForm('new')}><Icon name="plus" /> Add Product</button>
          )}
        </header>

        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
        {loadError && <p className="cf-note cf-note--error">Could not load your products: {loadError}</p>}

        {editing !== null && (
          <div ref={formRef} className="fp-form">
            <ProductForm key={editing === 'new' ? 'new' : editing.product_id} editing={editing} ownerId={profile.user_id}
              categories={categories} marketRows={marketRows} onSaved={saved} onCancel={() => setEditing(null)}
              title={editing === 'new' ? 'Add Product' : `Edit Product: ${editing.product_name}`} />
          </div>
        )}

        <section className="cf-card fm-panel fp" aria-labelledby="fp-title">
          <div className="fm-panel__head">
            <h2 id="fp-title">Your products ({products.length})</h2>
            {products.length > 0 && (
              <div className="fp-views" role="tablist" aria-label="Filter products">
                {VIEWS.map((v) => (
                  <button key={v.key} type="button" role="tab" aria-selected={view === v.key} className={view === v.key ? 'fp-view is-on' : 'fp-view'} onClick={() => setView(v.key)}>
                    {v.label} <span>({products.filter(v.test).length})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {!loaded ? (
            <p className="fm-empty">Loading…</p>
          ) : products.length === 0 ? (
            <div className="fp-empty">
              <p>You have not added any products yet.</p>
              <button type="button" className="cf-btn cf-btn--primary" onClick={() => openForm('new')}>Add your first harvest</button>
            </div>
          ) : shown.length === 0 ? (
            <p className="fm-empty">No {current.label.toLowerCase()} products.</p>
          ) : (
            <ul className="fp-list">
              {shown.map((row) => {
                const ugly = row.produce_condition === 'Ugly'
                return (
                  <li key={row.product_id} className={row.is_active ? 'fp-item' : 'fp-item is-hidden'} id={`product-${row.product_id}`}>
                    {row.image_url ? <img src={row.image_url} alt="" className="fp-item__img" /> : <span className="fp-item__img fp-item__img--none">No photo</span>}
                    <div className="fp-item__main">
                      <p className="fp-item__name">
                        <strong>{row.product_name}</strong>
                        {ugly && <span className="fp-tag fp-tag--ugly">Ugly −{Number(row.discount_percentage)}%</span>}
                        {row.created_by && row.created_by !== row.user_id && <span className="fp-tag">Posted for you by eFarm staff</span>}
                      </p>
                      <p className="fp-item__meta">
                        <span>{row.categories?.category_name}</span>
                        {row.harvest_season && <span>{row.harvest_season}</span>}
                        {row.created_at && <span>Added {formatDate(row.created_at.slice(0, 10))}</span>}
                      </p>
                    </div>
                    <div className="fp-item__price">
                      {ugly ? <><s>{peso(row.price)}</s> <strong>{peso(discountedPrice(Number(row.price), Number(row.discount_percentage)))}</strong></> : <strong>{peso(row.price)}</strong>}
                      <span>per {row.unit}</span>
                    </div>
                    <div className={row.stock === 0 ? 'fp-item__stock stock-out' : 'fp-item__stock'}>
                      <strong>{row.stock === 0 ? 'Sold out' : `${row.stock} ${row.unit}`}</strong>
                      <span>{row.stock === 0 ? 'no stock left' : 'in stock'}</span>
                    </div>
                    <span className={row.is_active ? 'st st--completed fp-item__status' : 'st st--hidden fp-item__status'}>{row.is_active ? 'Shown' : 'Hidden'}</span>
                    <div className="fp-item__actions">
                      <button type="button" className="cf-btn cf-btn--ghost fo-btn" onClick={() => openForm(row)}>Edit</button>
                      <button type="button" className="cf-link fo-link" onClick={() => toggleActive(row)}>{row.is_active ? 'Hide' : 'Show'}</button>
                      <button type="button" className="cf-link fo-link fo-link--danger" onClick={() => setDeleting(row)}>Delete</button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        busy={busy}
        title="Delete this product?"
        text={deleting ? `${deleting.product_name} will be removed from eFarm. This cannot be undone. (Products in past orders can only be hidden.)` : ''}
        confirmLabel="Yes, delete"
        busyLabel="Deleting…"
        cancelLabel="Keep it"
        onConfirm={handleDelete}
        onCancel={() => !busy && setDeleting(null)}
      />
    </div>
  )
}
