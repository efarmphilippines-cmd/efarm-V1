import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { discountedPrice, peso } from '../lib/pricing'
import { fetchMarketPrices } from '../lib/marketPrices'
import { fetchCategories, fetchMyProducts, removeProductImage } from '../lib/products'
import ProductForm from '../components/ProductForm'
import './Dashboard.css'
import './FarmerProducts.css'

// My Products (farmers only): add, edit, hide and delete your own products.
// The database (RLS) also checks that only APPROVED farmers can add or change products,
// and only their own. The form itself is in components/ProductForm.jsx.

export default function FarmerProducts() {
  const { profile } = useAuth()
  const approved = profile.account_status === 'active'

  const [categories, setCategories] = useState([])
  const [marketRows, setMarketRows] = useState([])
  const [products, setProducts] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState(null)

  const [editing, setEditing] = useState(null) // null = form closed, 'new' or a product row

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

  async function handleDelete(row) {
    if (!window.confirm(`Delete ${row.product_name}? This cannot be undone.`)) return
    setNotice(null)
    const { error } = await supabase.from('products').delete().eq('product_id', row.product_id)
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
      <section className="dash container">
        <h1 className="dash__title">My Products</h1>
        <div className="dash-banner dash-banner--pending" role="status">
          <h2>Waiting for approval</h2>
          <p>You can add products as soon as an eFarm admin approves your farmer account. <Link to="/farmer">Back to dashboard</Link></p>
        </div>
      </section>
    )
  }

  return (
    <section className="dash container">
      <div className="dash-card__head">
        <div>
          <h1 className="dash__title">My Products</h1>
          <p className="dash__hello">Only active products are shown to buyers.</p>
        </div>
        {editing === null && (
          <button type="button" className="btn btn--green" onClick={() => openForm('new')}>+ Add product</button>
        )}
      </div>

      {notice && <p className={`dash-notice dash-notice--${notice.type}`} role="status">{notice.text}</p>}
      {loadError && <p className="dash-notice dash-notice--error">Could not load your products: {loadError}</p>}

      {editing !== null && (
        <ProductForm key={editing === 'new' ? 'new' : editing.product_id} editing={editing} ownerId={profile.user_id}
          categories={categories} marketRows={marketRows} onSaved={saved} onCancel={() => setEditing(null)} />
      )}

      <div className="dash-card">
        <h2>Your products ({products.length})</h2>
        {!loaded ? (
          <p className="dash-empty">Loading…</p>
        ) : products.length === 0 ? (
          <p className="dash-empty">You have not added any products yet. Click “+ Add product” to list your first harvest.</p>
        ) : (
          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr><th>Photo</th><th>Product</th><th>Crop</th><th>Price</th><th>Stock</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {products.map((row) => {
                  const ugly = row.produce_condition === 'Ugly'
                  return (
                    <tr key={row.product_id}>
                      <td>
                        {row.image_url ? <img src={row.image_url} alt="" className="product-thumb" /> : <span className="product-thumb product-thumb--empty">No photo</span>}
                      </td>
                      <td>
                        {row.product_name}{ugly && <span className="tag-ugly">Ugly −{Number(row.discount_percentage)}%</span>}
                        {row.created_by && row.created_by !== row.user_id && <span className="tag-helped">Posted for you by eFarm staff</span>}
                      </td>
                      <td>{row.categories?.category_name}</td>
                      <td>
                        {ugly ? <><s>{peso(row.price)}</s> {peso(discountedPrice(Number(row.price), Number(row.discount_percentage)))}</> : peso(row.price)} / {row.unit}
                      </td>
                      <td className={row.stock === 0 ? 'stock-out' : ''}>{row.stock === 0 ? 'Sold out' : `${row.stock} ${row.unit}`}</td>
                      <td><span className={`status status--${row.is_active ? 'active' : 'pending'}`}>{row.is_active ? 'Shown' : 'Hidden'}</span></td>
                      <td className="dash-actions">
                        <button type="button" className="btn btn--green btn--small" onClick={() => openForm(row)}>Edit</button>
                        <button type="button" className="btn btn--white btn--small" onClick={() => toggleActive(row)}>{row.is_active ? 'Hide' : 'Show'}</button>
                        <button type="button" className="btn btn--white btn--small" onClick={() => handleDelete(row)}>Delete</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}

