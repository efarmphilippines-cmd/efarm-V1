import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { useAdminData } from '../components/admin/AdminLayout'
import { Panel, Pill } from '../components/admin/AdminUi'
import { UserIcon, LeafIcon, CartIcon, BoxIcon, ClockIcon, PowerIcon, TrashIcon } from '../components/admin/AdminIcons'
import AccountActions from '../components/admin/AccountActions'
import FarmerAvatar from '../components/FarmerAvatar'
import { ACCOUNT_LABEL } from '../lib/adminActions'
import { accountLinks, fetchCropsOf, ACTION_LABEL } from '../lib/adminAccounts'
import { shortDate } from '../lib/adminReports'
import { farmArea, yearsLabel } from '../lib/farmer'
import { orderNumber, formatDateTime, paymentLabel } from '../lib/orders'
import { peso } from '../lib/pricing'

// One consumer or farmer account, for admins — /admin/accounts/view?id=<user id>&role=farmer|buyer
// Shows only what the database has (no passwords or sign-in details exist in these tables).
// Deactivate / Reactivate / Delete Account open the windows in AccountActions.jsx.
export default function AdminAccount() {
  const { data, reload } = useAdminData()
  const { profile: me } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const id = params.get('id')
  const [action, setAction] = useState(null)
  const [notice, setNotice] = useState(null)
  const [crops, setCrops] = useState({ state: 'loading', rows: [] })

  const person = data.people[id]
  const isFarmer = person?.user_role === 'farmer'

  useEffect(() => {
    if (!isFarmer) return
    fetchCropsOf(id).then((rows) => setCrops({ state: 'ready', rows })).catch(() => setCrops({ state: 'error', rows: [] }))
  }, [id, isFarmer])

  if (!person) {
    return (
      <div className="admin-page">
        <Panel title="Account not found">
          <p className="admin-empty">This account does not exist (it may have been permanently deleted).</p>
          <Link to="/admin/users" className="admin-btn admin-btn--outline">Back to Consumers</Link>
        </Panel>
      </div>
    )
  }

  const links = accountLinks(person, data)
  const back = isFarmer ? { to: '/admin/farmers', label: 'Farmers' } : person.user_role === 'buyer' ? { to: '/admin/users', label: 'Consumers' } : { to: '/admin/admins', label: 'Admins' }
  const manageable = (person.user_role === 'buyer' || isFarmer) && person.user_id !== me.user_id && person.account_status !== 'deleted'
  const deleted = person.account_status === 'deleted'
  const completedTotal = links.completed.reduce((s, o) => s + Number(o.total_amount), 0)
  const paidTotal = links.orders.filter((o) => o.payment_status === 'Paid' && o.order_status !== 'Cancelled').reduce((s, o) => s + Number(o.total_amount), 0)
  const unpaid = links.orders.filter((o) => o.payment_status === 'Unpaid' && o.order_status !== 'Cancelled')
  const history = data.audit.filter((a) => a.target_id === person.user_id)
  const area = farmArea(person)

  async function done(message, result) {
    setAction(null)
    if (result?.mode === 'deleted') {
      await reload().catch(() => {})
      navigate(`${back.to}?notice=${encodeURIComponent(message)}`)
      return
    }
    setNotice({ type: 'ok', text: message })
    await reload().catch(() => {})
  }

  return (
    <div className="admin-page acct">
      <Link to={back.to} className="acct__back">← {back.label}</Link>

      <section className="admin-panel acct-head">
        <FarmerAvatar farmer={person} className="acct-head__photo" />
        <div className="acct-head__text">
          <h1>{person.full_name}</h1>
          <p>{deleted ? 'Personal details were erased when the account was deleted.' : person.email}</p>
          <div className="acct-head__tags">
            <Pill value={isFarmer ? 'Active' : 'Hidden'}>{isFarmer ? 'Farmer' : person.user_role === 'buyer' ? 'Consumer' : 'Admin'}</Pill>
            <Pill value={person.account_status}>{ACCOUNT_LABEL[person.account_status]}</Pill>
            <span className="admin-muted">Registered {shortDate(person.created_at)}</span>
          </div>
        </div>
        {manageable && (
          <div className="acct-head__actions">
            {person.account_status === 'suspended' ? (
              <button type="button" className="admin-btn admin-btn--green" onClick={() => setAction('reactivate')}><PowerIcon size={15} /> Reactivate Account</button>
            ) : (
              <button type="button" className="admin-btn admin-btn--outline" onClick={() => setAction('deactivate')}><PowerIcon size={15} /> Deactivate</button>
            )}
            <button type="button" className="admin-btn admin-btn--danger admin-btn--small acct-head__delete" onClick={() => setAction('delete')}><TrashIcon size={14} /> Delete Account</button>
          </div>
        )}
      </section>

      {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}
      {person.user_id === me.user_id && <p className="admin-notice admin-notice--ok">This is your own account. Manage it in My Profile and Account Settings.</p>}
      {deleted && <p className="admin-notice admin-notice--error">This account was deleted. Its orders are kept for the records and it cannot be reactivated.</p>}

      <div className="acct-grid">
        <div className="acct-main">
          <Panel title="Personal information" icon={UserIcon}>
            <dl className="acct-facts">
              <div><dt>Full name</dt><dd>{person.full_name}</dd></div>
              <div><dt>Email</dt><dd>{deleted ? '—' : person.email}</dd></div>
              <div><dt>Contact number</dt><dd>{person.contact_number || <Missing />}</dd></div>
              {!isFarmer && <div><dt>Saved delivery address</dt><dd>{person.address || <Missing />}</dd></div>}
              {isFarmer && <div><dt>Age</dt><dd>{person.age != null ? <>{person.age} <span className="admin-muted">({person.show_age ? 'shown publicly' : 'private'})</span></> : <Missing />}</dd></div>}
              <div><dt>Registered</dt><dd>{formatDateTime(person.created_at)}</dd></div>
              <div><dt>Account status</dt><dd>{ACCOUNT_LABEL[person.account_status]}</dd></div>
            </dl>
          </Panel>

          {isFarmer && (
            <Panel title="Public farmer profile" icon={LeafIcon}
              action={person.account_status === 'active' ? <Link to={`/farmers/view?id=${person.user_id}`} className="admin-link">Open public profile ↗</Link> : null}>
              <dl className="acct-facts">
                <div><dt>Farm name</dt><dd>{person.farm_name || <Missing />}</dd></div>
                <div><dt>Farm location</dt><dd>{area || <Missing />}{person.farm_location ? <span className="admin-muted"> · {person.farm_location}</span> : null}</dd></div>
                <div><dt>Experience</dt><dd>{person.years_farming != null ? yearsLabel(person.years_farming) : <Missing />}</dd></div>
                <div><dt>About me</dt><dd className="acct-bio">{person.bio || <Missing />}</dd></div>
                <div>
                  <dt>Crops I grow</dt>
                  <dd>
                    {crops.state === 'loading' ? '…' : crops.state === 'error' ? <span className="admin-muted">Could not be loaded</span> : crops.rows.length === 0 ? <Missing /> : (
                      <ul className="acct-crops">
                        {crops.rows.map((c) => <li key={c.crop_id}><strong>{c.crop_name}</strong>{c.description && <span> — {c.description}</span>}</li>)}
                      </ul>
                    )}
                  </dd>
                </div>
              </dl>
            </Panel>
          )}

          {isFarmer && (
            <Panel title={`Products (${links.products.length})`} icon={BoxIcon}
              action={links.products.length > 0 ? <Link to={`/admin/products?q=${encodeURIComponent(person.full_name)}`} className="admin-link">Manage in Products</Link> : null}>
              {links.products.length === 0 ? <p className="admin-empty">No products listed.</p> : (
                <ul className="acct-products">
                  {links.products.map((p) => (
                    <li key={p.product_id}>
                      {p.image_url ? <img src={p.image_url} alt="" /> : <span className="acct-products__none" />}
                      <span className="acct-products__name">{p.product_name}</span>
                      <span>{peso(p.price)} / {p.unit}</span>
                      <span>{p.stock === 0 ? 'Sold out' : `${p.stock} ${p.unit}`}</span>
                      <Pill value={p.is_active ? 'Active' : 'Hidden'}>{p.is_active ? 'Shown' : 'Hidden'}</Pill>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          <Panel title={`Orders (${links.orders.length})`} icon={CartIcon}
            subtitle={isFarmer ? 'Orders buyers placed with this farm' : 'Orders this consumer placed'}>
            {links.orders.length === 0 ? <p className="admin-empty">No orders.</p> : (
              <div className="admin-table-wrap">
                <table className="admin-table admin-table--compact">
                  <thead><tr><th>Order</th><th>Date</th><th>{isFarmer ? 'Buyer' : 'Farm'}</th><th>Total</th><th>Payment</th><th>Status</th></tr></thead>
                  <tbody>
                    {links.orders.map((o) => {
                      const other = data.people[isFarmer ? o.buyer_id : o.farmer_id]
                      return (
                        <tr key={o.order_id}>
                          <td><Link to={`/admin/orders?open=${o.order_id}`} className="admin-link">{orderNumber(o.order_id)}</Link></td>
                          <td>{shortDate(o.order_date)}</td>
                          <td>{isFarmer ? (o.contact_name || other?.full_name || 'Buyer') : (other?.farm_name || other?.full_name || 'Farm')}</td>
                          <td>{peso(o.total_amount)}</td>
                          <td>{paymentLabel(o)} · <Pill value={o.payment_status} /></td>
                          <td><Pill value={o.order_status} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <aside className="acct-side">
          <Panel title="Summary">
            <dl className="acct-sum">
              <div><dt>Orders</dt><dd>{links.orders.length}</dd></div>
              <div><dt>Open (Pending / Confirmed)</dt><dd className={links.open.length ? 'is-warn' : ''}>{links.open.length}</dd></div>
              <div><dt>Completed</dt><dd>{links.completed.length}</dd></div>
              <div><dt>{isFarmer ? 'Completed sales' : 'Completed purchases'}</dt><dd>{peso(completedTotal)}</dd></div>
              <div><dt>Marked as paid</dt><dd>{peso(paidTotal)}</dd></div>
              <div><dt>Unpaid (not cancelled)</dt><dd>{unpaid.length}</dd></div>
              {isFarmer && <div><dt>Products shown</dt><dd>{links.activeProducts.length} of {links.products.length}</dd></div>}
            </dl>
            <p className="admin-note">Payment references are only shown on the Payments page, where they are checked.</p>
          </Panel>

          <Panel title="Account activity" icon={ClockIcon}>
            {history.length === 0 ? <p className="admin-empty">No admin actions recorded for this account.</p> : (
              <ul className="acct-log">
                {history.map((h) => (
                  <li key={h.log_id}>
                    <strong>{ACTION_LABEL[h.action]}</strong>
                    <span>{formatDateTime(h.created_at)} · by {h.admin_name || 'an admin'}</span>
                    {h.reason && <span className="acct-log__reason">“{h.reason}”</span>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>

      <AccountActions person={person} action={action} data={data} onClose={() => setAction(null)} onDone={done} />
    </div>
  )
}

const Missing = () => <span className="admin-muted">Not added</span>
