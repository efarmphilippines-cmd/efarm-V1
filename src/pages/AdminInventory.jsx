import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages, MoreMenu } from '../components/admin/AdminUi'
import { BoxIcon, SearchIcon, PencilIcon } from '../components/admin/AdminIcons'
import { setStock } from '../lib/adminActions'
import { farmLabel, stockStatus, CATEGORY_IMAGES, LOW_STOCK } from '../lib/adminReports'

// Inventory (admins only; Figma: efarm_inventory_dashboard_new 1): stock levels of every product.
// Farmers normally update their own stock; an admin can correct a number here (for example,
// when a farmer phones in a change). Stock also goes down automatically when buyers order
// and goes back up when an order is cancelled.
export function skuOf(product, category) {
  return `EF-${(category?.slug ?? 'item').toUpperCase()}-${String(product.product_id).padStart(3, '0')}`
}

export default function AdminInventory() {
  const { data, reload } = useAdminData()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [stock, setStockFilter] = useState('all')
  const [editId, setEditId] = useState(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  const { products, categories, people } = data
  const catById = Object.fromEntries(categories.map((c) => [c.category_id, c]))
  const words = search.trim().toLowerCase()
  const rows = products
    .filter((p) =>
      (category === 'all' || String(p.category_id) === category) &&
      (stock === 'all' || stockStatus(p.stock).key === stock) &&
      (!words || p.product_name.toLowerCase().includes(words) || skuOf(p, catById[p.category_id]).toLowerCase().includes(words) || farmLabel(people[p.user_id]).toLowerCase().includes(words)))
    .sort((a, b) => a.stock - b.stock || a.product_name.localeCompare(b.product_name))
  const pager = usePages(rows, 10, [search, category, stock].join('|'))

  function startEdit(p) {
    setEditId(p.product_id)
    setValue(String(p.stock))
    setError('')
    setNotice(null)
  }

  async function save(event, p) {
    event.preventDefault()
    if (!/^\d+$/.test(value.trim()) || Number(value) > 1000000) {
      setError('Enter a whole number from 0 to 1,000,000.')
      return
    }
    const next = Number(value)
    if (next === p.stock) {
      setEditId(null)
      return
    }
    setBusy(true)
    try {
      await setStock(p.product_id, next)
      await reload()
      setNotice({ type: 'ok', text: `${p.product_name}: stock changed from ${p.stock} to ${next} ${p.unit}.` })
      setEditId(null)
    } catch (err) {
      setError(`Could not save: ${err.message}`)
    }
    setBusy(false)
  }

  return (
    <div className="admin-page">
      <PageHead title="Inventory" subtitle="Monitor product stocks and inventory levels." />

      <div className="admin-filters admin-filters--bar">
        <label className="admin-input admin-input--grow">
          <SearchIcon size={16} />
          <span className="sr-only">Search inventory</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product name, SKU or farm..." />
        </label>
        <label className="admin-input">
          <span className="sr-only">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All Categories</option>
            {categories.map((c) => <option key={c.category_id} value={String(c.category_id)}>{c.category_name}</option>)}
          </select>
        </label>
        <label className="admin-input">
          <span className="sr-only">Stock status</span>
          <select value={stock} onChange={(e) => setStockFilter(e.target.value)}>
            <option value="all">Stock Status</option>
            <option value="in">In Stock</option>
            <option value="low">Low Stock ({LOW_STOCK} or fewer)</option>
            <option value="out">Out of Stock</option>
          </select>
        </label>
        <span className="admin-chip"><BoxIcon size={16} /> {products.length} inventory {products.length === 1 ? 'item' : 'items'}</span>
      </div>
      {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

      <Panel title="Inventory List" icon={BoxIcon} subtitle="Track current stock levels across all products. Lowest stock is shown first.">
        {rows.length === 0 ? (
          <p className="admin-empty">{products.length === 0 ? 'No products have been listed yet.' : 'No products match these filters.'}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>#</th><th>Product</th><th>Farm</th><th>Current Stock</th><th>Unit</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {pager.shown.map((p, i) => {
                  const cat = catById[p.category_id]
                  const s = stockStatus(p.stock)
                  const editing = editId === p.product_id
                  return (
                    <tr key={p.product_id}>
                      <td>{pager.start + i + 1}</td>
                      <td>
                        <div className="admin-who">
                          <img className="admin-thumb" src={p.image_url || CATEGORY_IMAGES[cat?.slug] || '/images/home/cat-rice.png'} alt="" />
                          <div><strong>{p.product_name}</strong><span>SKU: {skuOf(p, cat)}{p.is_active ? '' : ' · hidden'}</span></div>
                        </div>
                      </td>
                      <td>{farmLabel(people[p.user_id])}</td>
                      <td>
                        {editing ? (
                          <form className="admin-stock-form" onSubmit={(e) => save(e, p)} noValidate>
                            <label htmlFor={`stock-${p.product_id}`} className="sr-only">New stock for {p.product_name}</label>
                            <input id={`stock-${p.product_id}`} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} autoFocus aria-invalid={Boolean(error)} />
                            <button type="submit" className="admin-btn admin-btn--green admin-btn--small" disabled={busy}>Save</button>
                            <button type="button" className="admin-btn admin-btn--outline admin-btn--small" onClick={() => setEditId(null)}>Cancel</button>
                            {error && <p className="admin-field-error">{error}</p>}
                          </form>
                        ) : (
                          <strong>{p.stock.toLocaleString('en-PH')}</strong>
                        )}
                      </td>
                      <td>{p.unit}</td>
                      <td><Pill value={s.key}>{s.label}</Pill></td>
                      <td>
                        <div className="admin-row-actions">
                          <button type="button" className="admin-icon-btn" aria-label={`Edit stock of ${p.product_name}`} onClick={() => startEdit(p)} disabled={editing}>
                            <PencilIcon size={16} />
                          </button>
                          <MoreMenu label={`Actions for ${p.product_name}`} items={[
                            { label: 'Edit stock', onClick: () => startEdit(p) },
                            { label: 'Open in Products', onClick: () => navigate(`/admin/products?q=${encodeURIComponent(p.product_name)}`) },
                          ]} />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="inventory items" />
      </Panel>
    </div>
  )
}
