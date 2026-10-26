import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { checkProductForm } from '../lib/validate'
import { discountedPrice, peso } from '../lib/pricing'
import { suggestionFrom } from '../lib/marketPrices'
import { formatDate } from '../lib/orders'
import { UNITS, uploadProductImage, removeProductImage } from '../lib/products'
import { shrinkImage, PRODUCT_PHOTO } from '../lib/shrinkImage'
import '../pages/Dashboard.css'
import '../pages/FarmerProducts.css'

// The add / edit product form. Used by farmers (My Products) and by admins
// (Authorized Personnel) who post or update a listing FOR a farmer.
// ownerId = the farmer who owns the product. The database decides who may save it:
// a farmer only for themselves, an admin only for an approved farmer (06_admin_assisted_products.sql).
export const EMPTY_PRODUCT = {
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

export function productToForm(row) {
  return {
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
  }
}

export default function ProductForm({ editing, ownerId, ownerError, categories, marketRows, onSaved, onCancel, title, children }) {
  const [form, setForm] = useState(editing === 'new' ? EMPTY_PRODUCT : productToForm(editing))
  const [imageFile, setImageFile] = useState(null)
  const [preparing, setPreparing] = useState(false) // true while a big photo is being made smaller
  const [preview, setPreview] = useState(editing === 'new' ? '' : editing.image_url || '')
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [busy, setBusy] = useState(false)

  // Show a preview of the chosen photo
  useEffect(() => {
    if (!imageFile) return
    const url = URL.createObjectURL(imageFile)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [imageFile])

  // A chosen photo is made smaller on the device first (see lib/shrinkImage.js)
  async function pickPhoto(event) {
    const file = event.target.files[0]
    event.target.value = '' // lets the same photo be chosen again later
    if (!file) return
    setPreparing(true)
    setErrors((current) => ({ ...current, image: '' }))
    try {
      setImageFile(await shrinkImage(file, PRODUCT_PHOTO))
    } catch (error) {
      setErrors((current) => ({ ...current, image: error.message }))
    }
    setPreparing(false)
  }

  function update(field) {
    return (event) => {
      const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
      setForm((current) => ({ ...current, [field]: value }))
    }
  }

  // Pricing Advisor for the chosen crop and unit (latest admin-recorded market price)
  const sameCrop = marketRows.filter((r) => String(r.category_id) === String(form.category_id) && r.unit === form.unit)
  const suggestion = suggestionFrom(sameCrop[sameCrop.length - 1] ?? null)

  const isUgly = form.produce_condition === 'Ugly'
  const previewPrice = isUgly && Number(form.price) > 0 && Number(form.discount_percentage) > 0
    ? discountedPrice(Number(form.price), Number(form.discount_percentage))
    : null

  async function handleSave(event) {
    event.preventDefault()
    const found = checkProductForm(form, imageFile)
    if (ownerError) found.owner = ownerError
    // Keep showing a message about a refused photo (the product can still be saved without it)
    setErrors(errors.image && !found.image ? { ...found, image: errors.image } : found)
    setSaveError('')
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      const oldImage = editing === 'new' ? null : editing.image_url
      // Upload the new photo first (into the farmer's folder); the old one is removed only after saving
      const imageUrl = imageFile ? await uploadProductImage(ownerId, imageFile) : oldImage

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

      const { data, error } =
        editing === 'new'
          ? await supabase.from('products').insert({ ...row, user_id: ownerId }).select('product_id')
          : await supabase.from('products').update(row).eq('product_id', editing.product_id).select('product_id')
      if (error || !data || data.length === 0) {
        if (imageFile) await removeProductImage(imageUrl) // do not leave an unused photo behind
        throw error ?? new Error('The database did not allow this change.')
      }
      if (imageFile && oldImage) await removeProductImage(oldImage)
      setBusy(false)
      onSaved(editing === 'new' ? `${row.product_name} was added.` : `${row.product_name} was updated.`)
    } catch (error) {
      setBusy(false)
      const refused = /row-level security|did not allow/i.test(error.message)
      setSaveError(refused
        ? 'Could not save: the database did not allow this. The farmer may no longer be approved, or your account cannot post for them.'
        : `Could not save: ${error.message}`)
    }
  }

  return (
    <form className="dash-card product-form" onSubmit={handleSave} noValidate>
      <h2>{title ?? (editing === 'new' ? 'Add a product' : `Edit ${editing.product_name}`)}</h2>
      {children}

      <div className="product-form__grid">
        <div className="product-form__photo">
          <span className="product-form__label">Photo</span>
          <div className="product-form__preview">
            {preview ? <img src={preview} alt="Product preview" /> : <span>No photo yet</span>}
          </div>
          <label className="btn btn--white btn--small product-form__file">
            {preparing ? 'Preparing photo…' : preview ? 'Change photo' : 'Choose photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickPhoto} disabled={preparing} />
          </label>
          <p className="dash-help">JPG, PNG or WEBP. Any phone photo works: it is made smaller automatically before uploading. Use a real photo of your own produce.</p>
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
        <button type="submit" className="btn btn--green" disabled={busy || preparing}>{busy ? 'Saving…' : 'Save product'}</button>
        <button type="button" className="btn btn--white" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
      {errors.owner && <p className="dash-field__error">{errors.owner}</p>}
      {saveError && <p className="dash-notice dash-notice--error" role="alert">{saveError}</p>}
    </form>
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
