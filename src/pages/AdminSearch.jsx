import { Link, useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill } from '../components/admin/AdminUi'
import { CartIcon, LeafIcon, UserIcon } from '../components/admin/AdminIcons'
import { farmLabel } from '../lib/adminReports'
import { orderNumber } from '../lib/orders'
import { ACCOUNT_LABEL } from '../lib/adminActions'
import { peso } from '../lib/pricing'

// Results of the search box in the admin top bar: orders, products and accounts.
const ROLE = { buyer: 'Buyer', farmer: 'Farmer', admin: 'Admin' }
const PAGE_FOR = { buyer: '/admin/users', farmer: '/admin/farmers', admin: '/admin/admins' }

export default function AdminSearch() {
  const { data } = useAdminData()
  const [params] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  const words = q.toLowerCase()
  const { orders, products, profiles, people } = data
  const has = (...values) => values.some((v) => (v || '').toString().toLowerCase().includes(words))

  const foundOrders = words ? orders.filter((o) => has(orderNumber(o.order_id), people[o.buyer_id]?.full_name, farmLabel(people[o.farmer_id]), o.gcash_reference)).slice(0, 20) : []
  const foundProducts = words ? products.filter((p) => has(p.product_name, farmLabel(people[p.user_id]))).slice(0, 20) : []
  const foundPeople = words ? profiles.filter((p) => has(p.full_name, p.email, p.contact_number, p.farm_name, p.farm_location)).slice(0, 20) : []
  const total = foundOrders.length + foundProducts.length + foundPeople.length

  return (
    <div className="admin-page">
      <PageHead title="Search" subtitle={q ? `${total} ${total === 1 ? 'result' : 'results'} for “${q}”` : 'Type in the search box above.'} />

      {q && total === 0 && <Panel><p className="admin-empty">Nothing matches “{q}”. Try an order number (EF-00012), a name, or a product.</p></Panel>}

      {foundOrders.length > 0 && (
        <Panel title="Orders" icon={CartIcon}>
          <ul className="admin-results">
            {foundOrders.map((o) => (
              <li key={o.order_id}>
                <Link to={`/admin/orders?open=${o.order_id}&q=${encodeURIComponent(orderNumber(o.order_id))}`}>{orderNumber(o.order_id)}</Link>
                <span>{people[o.buyer_id]?.full_name ?? 'Buyer'} → {farmLabel(people[o.farmer_id])}</span>
                <span>{peso(o.total_amount)}</span>
                <Pill value={o.order_status} />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {foundProducts.length > 0 && (
        <Panel title="Products" icon={LeafIcon}>
          <ul className="admin-results">
            {foundProducts.map((p) => (
              <li key={p.product_id}>
                <Link to={`/admin/products?q=${encodeURIComponent(p.product_name)}`}>{p.product_name}</Link>
                <span>{farmLabel(people[p.user_id])}</span>
                <span>{p.stock} {p.unit} left</span>
                <Pill value={p.is_active ? 'Active' : 'Hidden'} />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {foundPeople.length > 0 && (
        <Panel title="Accounts" icon={UserIcon}>
          <ul className="admin-results">
            {foundPeople.map((p) => (
              <li key={p.user_id}>
                <Link to={PAGE_FOR[p.user_role]}>{p.full_name}</Link>
                <span>{ROLE[p.user_role]}{p.farm_name ? ` · ${p.farm_name}` : ''}</span>
                <span>{p.email}</span>
                <Pill value={p.account_status}>{ACCOUNT_LABEL[p.account_status]}</Pill>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}
