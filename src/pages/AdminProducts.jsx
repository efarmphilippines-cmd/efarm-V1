import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages, MoreMenu } from '../components/admin/AdminUi'
import { LeafIcon, SearchIcon, PlusIcon } from '../components/admin/AdminIcons'
import AdminProductEditor from '../components/admin/AdminProductEditor'
import { farmLabel, stockStatus, CATEGORY_IMAGES, LOW_STOCK } from '../lib/adminReports'
import { discountedPrice, peso } from '../lib/pricing'

// Products (admins only; Figma: efarm_products_dashboard_new 1): every listing from every farm.
// Farmers add and edit their own products. Admins (Authorized Personnel) can also add or edit
// a product FOR an approved farmer (Specific Objective 3), and hide or show any listing.
// The database allows this only for admins (06_admin_assisted_products.sql).
const SORTS = {
  newest: { label: 'Sort: Newest Products', fn: (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '') || b.product_id - a.product_id },
  name: { label: 'Sort: Name (A–Z)', fn: (a, b) => a.product_name.localeCompare(b.product_name) },
  priceLow: { label: 'Sort: Price (low to high)', fn: (a, b) => a.price - b.price },
  priceHigh: { label: 'Sort: Price (high to low)', fn: (a, b) => b.price - a.price },
  stockLow: { label: 'Sort: Stock (lowest first)', fn: (a, b) => a.stock - b.stock },
}

export default function AdminProducts() {
  const { data, reload } = useAdminData()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [category, setCategory] = useState('all')
  const [stock, setStock] = useState('all')
  const [sort, setSort] = useState('newest')
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  // Product form: null = closed, 'new' = add, or a product row = edit. ?add=<farmer id> opens it for that farmer.
  const [editor, setEditor] = useState(params.get('add') ? 'new' : null)
  const [editorFarmer] = useState(params.get('add'))

  const { products, categories, people } = data
  const catById = Object.fromEntries(categories.map((c) => [c.category_id, c]))
  const words = search.trim().toLowerCase()
  const matching = products.filter((p) =>
    (category === 'all' || String(p.category_id) === category) &&
    (stock === 'all' || stockStatus(p.stock).key === stock) &&
    (!words || p.product_name.toLowerCase().includes(words) || farmLabel(people[p.user_id]).toLowerCase().includes(words)),
  )
  const tabs = [
    { value: 'all', label: 'All Products', rows: matching },
    { value: 'active', label: 'Active', rows: matching.filter((p) => p.is_active) },
    { value: 'hidden', label: 'Hidden', rows: matching.filter((p) => !p.is_active) },
  ]
  const rows = [...tabs.find((t) => t.value === tab).rows].sort(SORTS[sort].fn)
  const pager = usePages(rows, 8, [tab, search, category, stock, sort].join('|'))

  async function setActive(product, active) {
    const question = active
      ? `Show “${product.product_name}” on the marketplace again?`
      : `Hide “${product.product_name}” from the marketplace? Buyers will not see it until it is shown again.`
    if (!window.confirm(question)) return
    setBusyId(product.product_id)
    setNotice(null)
    try {
      const { data: changed, error } = await supabase.from('products').update({ is_active: active }).eq('product_id', product.product_id).select('product_id')
      if (error) throw error
      if (!changed || changed.length === 0) throw new Error('The database did not allow this change.')
      await reload()
      setNotice({ type: 'ok', text: `“${product.product_name}” is now ${active ? 'shown' : 'hidden'}.` })
    } catch (error) {
      setNotice({ type: 'error', text: `Could not update the product: ${error.message}` })
    }
    setBusyId(null)
  }

  return (
    <div className="admin-page">
      <PageHead title="Products" subtitle="Manage all farm products available in the marketplace. Farmers add their own; eFarm staff can post for a farmer.">
        {editor === null && (
          <button type="button" className="admin-btn admin-btn--green" onClick={() => { setEditor('new'); setNotice(null) }}>
            <PlusIcon size={16} /> Add Product
          </button>
        )}
      </PageHead>

      {editor !== null && (
        <AdminProductEditor
          key={editor === 'new' ? 'new' : editor.product_id}
          target={editor}
          farmerId={editor === 'new' ? editorFarmer : null}
          data={data}
          onCancel={() => setEditor(null)}
          onSaved={async (message) => {
            setEditor(null)
            setNotice({ type: 'ok', text: message })
            try { await reload() } catch (error) { setNotice({ type: 'error', text: error.message }) }
          }}
        />
      )}

      <Panel>
        <div className="admin-tabs" role="tablist" aria-label="Filter products">
          {tabs.map((t) => (
            <button key={t.value} type="button" role="tab" aria-selected={tab === t.value}
              className={tab === t.value ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setTab(t.value)}>
              {t.label} ({t.rows.length})
            </button>
          ))}
        </div>

        <div className="admin-filters">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <span className="sr-only">Search products</span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product or farm name..." />
          </label>
          <label className="admin-input">
            <span className="sr-only">Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">All Categories</option>
              {categories.map((c) => <option key={c.category_id} value={String(c.category_id)}>{c.category_name}</option>)}
            </select>
          </label>
          <label className="admin-input">
            <span className="sr-only">Stock</span>
            <select value={stock} onChange={(e) => setStock(e.target.value)}>
              <option value="all">All Stock</option>
              <option value="in">In Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock</option>
            </select>
          </label>
          <label className="admin-input">
            <span className="sr-only">Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {Object.entries(SORTS).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
            </select>
          </label>
        </div>
        {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

        {rows.length === 0 ? (
          <p className="admin-empty">{products.length === 0 ? 'No farmer has listed a product yet.' : 'No products match these filters.'}</p>
        ) : (
          <ul className="admin-cards">
            {pager.shown.map((p) => {
              const cat = catById[p.category_id]
              const farmer = people[p.user_id]
              const farmerOk = farmer?.user_role === 'farmer' && farmer.account_status === 'active'
              const price = p.produce_condition === 'Ugly' ? discountedPrice(Number(p.price), Number(p.discount_percentage)) : Number(p.price)
              return (
                <li key={p.product_id} className="admin-card">
                  <div className="admin-card__img">
                    <img src={p.image_url || CATEGORY_IMAGES[cat?.slug] || '/images/home/cat-rice.png'} alt="" />
                    <span className="admin-card__badge"><Pill value={p.is_active ? 'Active' : 'Hidden'} /></span>
                  </div>
                  <div className="admin-card__body">
                    <h3>{p.product_name}</h3>
                    <p className="admin-card__price">{peso(price)} / {p.unit}{p.produce_condition === 'Ugly' ? <small> Ugly Produce −{Number(p.discount_percentage)}%</small> : null}</p>
                    <p>Stock: {p.stock.toLocaleString('en-PH')} {p.unit} <Pill value={stockStatus(p.stock).key}>{stockStatus(p.stock).label}</Pill></p>
                    <p className="admin-muted">{cat?.category_name} · {farmLabel(farmer)}</p>
                    {!farmerOk && <p className="admin-muted">Not on the marketplace: the farmer’s account is not approved.</p>}
                    {p.created_by && p.created_by !== p.user_id && (
                      <p className="admin-muted">Posted by eFarm staff: {people[p.created_by]?.full_name ?? 'an admin'}</p>
                    )}
                  </div>
                  <div className="admin-card__more">
                    <MoreMenu label={`Actions for ${p.product_name}`} items={[
                      { label: 'Edit product', onClick: () => { setEditor(p); setNotice(null); window.scrollTo(0, 0) } },
                      p.is_active && farmerOk && { label: 'View on website', onClick: () => navigate(`/product?id=${p.product_id}`) },
                      p.is_active
                        ? { label: 'Hide from marketplace', disabled: busyId === p.product_id, onClick: () => setActive(p, false) }
                        : { label: 'Show on marketplace', disabled: busyId === p.product_id, onClick: () => setActive(p, true) },
                    ]} />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <Pager pager={pager} noun="products" />
      </Panel>
      <p className="admin-note"><LeafIcon size={14} /> Low stock means {LOW_STOCK} or fewer units left.</p>
    </div>
  )
}
