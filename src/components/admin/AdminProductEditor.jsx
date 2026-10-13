import { useEffect, useState } from 'react'
import ProductForm from '../ProductForm'
import { fetchMarketPrices } from '../../lib/marketPrices'
import { fetchProductForEdit } from '../../lib/products'
import { farmLabel } from '../../lib/adminReports'

// Admin (Authorized Personnel) posts or updates a product FOR a farmer (Specific Objective 3),
// for example when the farmer has no phone or internet. Only APPROVED farmers can be chosen;
// the database checks this too (06_admin_assisted_products.sql) and records which admin posted it.
// target = 'new' or a product row from the admin list; farmerId = farmer chosen before opening (optional).
export default function AdminProductEditor({ target, farmerId, data, onSaved, onCancel }) {
  const [marketRows, setMarketRows] = useState([])
  const [full, setFull] = useState(target === 'new' ? 'new' : null)
  const [loadError, setLoadError] = useState('')
  const [owner, setOwner] = useState(target === 'new' ? farmerId ?? '' : target.user_id)

  const farmers = data.profiles
    .filter((p) => p.user_role === 'farmer' && p.account_status === 'active')
    .sort((a, b) => farmLabel(a).localeCompare(farmLabel(b)))

  useEffect(() => {
    fetchMarketPrices().then(setMarketRows).catch(() => setMarketRows([])) // the form works without them
    if (target !== 'new') {
      fetchProductForEdit(target.product_id).then(setFull).catch((error) => setLoadError(error.message))
    }
  }, [target])

  if (loadError) {
    return (
      <div className="admin-panel">
        <p className="admin-notice admin-notice--error">Could not open the product: {loadError}</p>
        <button type="button" className="admin-btn admin-btn--outline" onClick={onCancel}>Close</button>
      </div>
    )
  }
  if (!full) return <p className="admin-loading">Opening the product…</p>

  const farmer = data.people[owner]
  const ownerOk = farmer && farmer.user_role === 'farmer' && farmer.account_status === 'active'
  const ownerError = !owner
    ? 'Choose the farmer this product belongs to.'
    : !ownerOk ? 'This farmer is not approved, so their products cannot be saved. Approve or reactivate the farmer first.' : ''

  return (
    <div className="admin-product-editor">
      <ProductForm
        key={target === 'new' ? 'new' : target.product_id}
        editing={full}
        ownerId={owner}
        ownerError={ownerError}
        categories={data.categories}
        marketRows={marketRows}
        title={target === 'new' ? 'Add a product for a farmer' : `Edit ${full.product_name}`}
        onSaved={(message) => onSaved(`${message} (${farmLabel(farmer)})`)}
        onCancel={onCancel}
      >
        <div className="admin-owner">
          {target === 'new' ? (
            <div className="dash-field">
              <label htmlFor="p-owner">Farmer (owner of the product)</label>
              <select id="p-owner" value={owner} onChange={(e) => setOwner(e.target.value)} aria-invalid={Boolean(ownerError)}>
                <option value="">Choose an approved farmer…</option>
                {farmers.map((f) => <option key={f.user_id} value={f.user_id}>{farmLabel(f)}</option>)}
              </select>
              {farmers.length === 0 && <p className="dash-field__error">No approved farmers yet. Approve a farmer in Farmers first.</p>}
            </div>
          ) : (
            <p className="admin-owner__fixed">Farmer: <strong>{farmLabel(farmer)}</strong></p>
          )}
          <p className="dash-help">
            You are posting for the farmer as eFarm staff. Use the farmer’s own price, stock and photo, and tell them what you posted.
            The farmer will see “Posted for you by eFarm staff” in My Products and can change it.
          </p>
        </div>
      </ProductForm>
    </div>
  )
}
