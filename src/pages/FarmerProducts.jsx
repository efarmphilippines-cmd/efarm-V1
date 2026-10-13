import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { checkProductForm } from '../lib/validate'
import { discountedPrice, peso } from '../lib/pricing'
import { fetchMarketPrices, suggestionFrom } from '../lib/marketPrices'
import { formatDate } from '../lib/orders'
import {
  UNITS,
  fetchCategories,
  fetchMyProducts,
  uploadProductImage,
  removeProductImage,
} from '../lib/products'
import './Dashboard.css'
import './FarmerProducts.css'

// My Products (farmers only): add, edit, hide and delete your own products.
// The database (RLS) also checks that only APPROVED farmers can add or change products,
// and only their own.
const EMPTY = {
  product_name: '',
  category_id: '',
  description: '',
  price: '',
  unit: 'kg',
  stock: '',
  produce_condition: 'Normal',
  discount_percentage: '',
  harvest_season: '',
  expected_harvest_start: '',
  expected_harvest_end: '',
  is_active: true,
}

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
  const [form, setForm] = useState(EMPTY)
  const [imageFile, setImageFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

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

  // Show a preview of the chosen photo
  useEffect(() => {
    if (!imageFile) return
    const url = URL.createObjectURL(imageFile)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [imageFile])

  function openNew() {
    setEditing('new')
    setForm(EMPTY)
    setImageFile(null)
    setPreview('')
    setErrors({})
    setNotice(null)
  }

  function openEdit(row) {
    setEditing(row)
    setForm({
      product_name: row.product_name,
      category_id: String(row.category_id),
      description: row.description ?? '',
      price: String(row.price),
      unit: row.unit,
      stock: String(row.stock),
      produce_condition: row.produce_condition,
      discount_percentage: row.produce_condition === 'Ugly' ? String(Number(row.discount_percentage)) : '',
      harvest_season: row.harvest_season ?? '',
      expected_harvest_start: row.expected_harvest_start ?? '',
      expected_harvest_end: row.expected_harvest_end ?? '',
      is_active: row.is_active,
    })
    setImageFile(null)
    setPreview(row.image_url || '')
    setErrors({})
    setNotice(null)
  }

  function closeForm() {
    setEditing(null)
    setImageFile(null)
    setPreview('')
  }

  function update(field) {
    return (event) => {
      const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
      setForm((current) => ({ ...current, [field]: value }))
    }
  }

  async function handleSave(event) {
    event.preventDefault()
    const found = checkProductForm(form, imageFile)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    setNotice(null)
    try {
      const oldImage = editing === 'new' ? null : editing.image_url
      // Upload the new photo first; the old one is removed only after the product is saved
      const imageUrl = imageFile ? await uploadProductImage(profile.user_id, imageFile) : oldImage

      const isUgly = form.produce_condition === 'Ugly'
      const row = {
        product_name: form.product_name.trim(),
        category_id: Number(form.category_id),
        description: form.description.trim() || null,
        price: Number(form.price),
        unit: form.unit,
        stock: Number(form.stock),
        produce_condition: form.produce_condition,
        discount_percentage: isUgly ? Number(form.discount_percentage) : 0,
        harvest_season: form.harvest_season.trim() || null,
        expected_harvest_start: form.expected_harvest_start || null,
        expected_harvest_end: form.expected_harvest_end || null,
        is_active: form.is_active,
        image_url: imageUrl,
        suggested_price: suggestion ? suggestion.suggested : null, // what the Pricing Advisor suggested when saved
      }

      const { error } =
        editing === 'new'
          ? await supabase.from('products').insert({ ...row, user_id: profile.user_id })
          : await supabase.from('products').update(row).eq('product_id', editing.product_id)
      if (error) {
        if (imageFile) await removeProductImage(imageUrl) // do not leave an unused photo behind
        throw error
      }
      if (imageFile && oldImage) await removeProductImage(oldImage)

      setNotice({ type: 'ok', text: editing === 'new' ? `${row.product_name} was added.` : `${row.product_name} was updated.` })
      closeForm()
      load()
    } catch (error) {
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
    }
    setBusy(false)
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

  // Pricing Advisor for the chosen crop and unit (latest admin-recorded market price)
  const sameCrop = marketRows.filter((r) => String(r.category_id) === String(form.category_id) && r.unit === form.unit)
  const suggestion = suggestionFrom(sameCrop[sameCrop.length - 1] ?? null)

  const isUgly = form.produce_condition === 'Ugly'
  const previewPrice = isUgly && Number(form.price) > 0 && Number(form.discount_percentage) > 0
    ? discountedPrice(Number(form.price), Number(form.discount_percentage))
    : null

  return (
    <section className="dash container">
      <div className="dash-card__head">
        <div>
          <h1 className="dash__title">My Products</h1>
          <p className="dash__hello">Only active products are shown to buyers.</p>
        </div>
        {editing === null && (
          <button type="button" className="btn btn--green" onClick={openNew}>+ Add product</button>
        )}
      </div>

      {notice && <p className={`dash-notice dash-notice--${notice.type}`} role="status">{notice.text}</p>}
      {loadError && <p className="dash-notice dash-notice--error">Could not load your products: {loadError}</p>}

      {editing !== null && (
        <form className="dash-card product-form" onSubmit={handleSave} noValidate>
          <h2>{editing === 'new' ? 'Add a product' : `Edit ${editing.product_name}`}</h2>

          <div className="product-form__grid">
            <div className="product-form__photo">
              <span className="product-form__label">Photo</span>
              <div className="product-form__preview">
                {preview ? <img src={preview} alt="Product preview" /> : <span>No photo yet</span>}
              </div>
              <label className="btn btn--white btn--small product-form__file">
                {preview ? 'Change photo' : 'Choose photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImageFile(e.target.files[0] || null)} />
              </label>
              <p className="dash-help">JPG, PNG or WEBP, up to 5 MB. Use a real photo of your own produce.</p>
              {errors.image && <p className="dash-field__error">{errors.image}</p>}
            </div>

            <div>
              <Field id="p-name" label="Product name" error={errors.product_name}>
                <input id="p-name" value={form.product_name} onChange={update('product_name')} placeholder="e.g. Dinorado Rice" maxLength={120} />
              </Field>
              <div className="product-form__row">
                <Field id="p-crop" label="Crop" error={errors.category_id}>
                  <select id="p-crop" value={form.category_id} onChange={update('category_id')}>
                    <option value="">Choose…</option>
                    {categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.category_name}</option>)}
                  </select>
                </Field>
                <Field id="p-condition" label="Condition">
                  <select id="p-condition" value={form.produce_condition} onChange={update('produce_condition')}>
                    <option value="Normal">Normal</option>
                    <option value="Ugly">Ugly Produce (discounted)</option>
                  </select>
                </Field>
              </div>
              <div className="product-form__row">
                <Field id="p-price" label="Price (₱)" error={errors.price}>
                  <input id="p-price" inputMode="decimal" value={form.price} onChange={update('price')} placeholder="52.00" />
                </Field>
                <Field id="p-unit" label="Per">
                  <select id="p-unit" value={form.unit} onChange={update('unit')}>
                    {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </Field>
                <Field id="p-stock" label={`Stock (${form.unit})`} error={errors.stock}>
                  <input id="p-stock" inputMode="numeric" value={form.stock} onChange={update('stock')} placeholder="100" />
                </Field>
              </div>
              {form.category_id && (
                <div className="advisor-hint" role="status">
                  {suggestion ? (
                    <>
                      <p>
                        <strong>Pricing Advisor:</strong> suggested {peso(suggestion.suggested)} per {form.unit}
                        <span className="dash-help"> (market average {peso(suggestion.record.market_average_price)} on {formatDate(suggestion.record.date_recorded)}, demand {suggestion.record.demand_level}, supply {suggestion.record.supply_level}{suggestion.record.is_demo ? ', demo data' : ''})</span>
                      </p>
                      <button type="button" className="btn btn--white btn--small"
                        onClick={() => setForm((current) => ({ ...current, price: suggestion.suggested.toFixed(2) }))}>
                        Use {peso(suggestion.suggested)}
                      </button>
                    </>
                  ) : (
                    <p className="dash-help">No market price recorded yet for this crop per {form.unit}, so there is no suggested price. You can still set your own price.</p>
                  )}
                </div>
              )}
              {isUgly && (
                <Field id="p-discount" label="Discount (%)" error={errors.discount_percentage}>
                  <input id="p-discount" inputMode="numeric" value={form.discount_percentage} onChange={update('discount_percentage')} placeholder="20" />
                  {previewPrice !== null && (
                    <p className="dash-help">Buyers will pay {peso(previewPrice)} per {form.unit}.</p>
                  )}
                </Field>
              )}
              <Field id="p-desc" label="Description (optional)">
                <textarea id="p-desc" rows="3" value={form.description} onChange={update('description')} maxLength={600}
                  placeholder="Variety, how it was grown, best use…" />
              </Field>
            </div>
          </div>

          <fieldset className="product-form__harvest">
            <legend>Harvest information (for the Harvest Season Tracker)</legend>
            <div className="product-form__row">
              <Field id="p-season" label="Harvest season">
                <input id="p-season" value={form.harvest_season} onChange={update('harvest_season')} placeholder="e.g. Wet season (Oct–Nov)" />
              </Field>
              <Field id="p-start" label="Expected harvest start">
                <input id="p-start" type="date" value={form.expected_harvest_start} onChange={update('expected_harvest_start')} />
              </Field>
              <Field id="p-end" label="Expected harvest end" error={errors.expected_harvest_end}>
                <input id="p-end" type="date" value={form.expected_harvest_end} onChange={update('expected_harvest_end')} />
              </Field>
            </div>
          </fieldset>

          <label className="product-form__active">
            <input type="checkbox" checked={form.is_active} onChange={update('is_active')} />
            Show this product to buyers
          </label>

          <div className="dash-form__actions">
            <button type="submit" className="btn btn--green" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button>
            <button type="button" className="btn btn--white" onClick={closeForm} disabled={busy}>Cancel</button>
          </div>
        </form>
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
                      <td>{row.product_name}{ugly && <span className="tag-ugly">Ugly −{Number(row.discount_percentage)}%</span>}</td>
                      <td>{row.categories?.category_name}</td>
                      <td>
                        {ugly ? <><s>{peso(row.price)}</s> {peso(discountedPrice(Number(row.price), Number(row.discount_percentage)))}</> : peso(row.price)} / {row.unit}
                      </td>
                      <td className={row.stock === 0 ? 'stock-out' : ''}>{row.stock === 0 ? 'Sold out' : `${row.stock} ${row.unit}`}</td>
                      <td><span className={`status status--${row.is_active ? 'active' : 'pending'}`}>{row.is_active ? 'Shown' : 'Hidden'}</span></td>
                      <td className="dash-actions">
                        <button type="button" className="btn btn--green btn--small" onClick={() => openEdit(row)}>Edit</button>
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

function Field({ id, label, error, children }) {
  return (
    <div className="dash-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p className="dash-field__error">{error}</p>}
    </div>
  )
}
