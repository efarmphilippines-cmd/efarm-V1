import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { ORDER_STATUS_CLASS } from '../components/OrderCard'
import {
  fetchMyOrders,
  fetchPeople,
  updateOrderStatus,
  setPaymentStatus,
  orderNumber,
  formatDateTime,
  ORDER_FILTERS,
} from '../lib/orders'
import { mapLink } from '../lib/mapbox'
import { peso } from '../lib/pricing'
import './Checkout.css'
import './Dashboard.css'

// Orders (farmers): orders received by this farm.
// Pending -> Confirm -> Mark completed. Cancel puts the stock back.
// "Mark as paid" after receiving the cash or checking the GCash reference in the farmer's own GCash app.
// The database checks every one of these moves (update_order_status, set_payment_status).
export default function FarmerOrders() {
  const { profile } = useAuth()
  const [orders, setOrders] = useState([])
  const [buyers, setBuyers] = useState({})
  const [state, setState] = useState('loading')
  const [filter, setFilter] = useState('Pending')
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const load = useCallback(async () => {
    try {
      const rows = await fetchMyOrders('farmer', profile.user_id)
      setBuyers(await fetchPeople([...new Set(rows.map((o) => o.buyer_id))]))
      setOrders(rows)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [profile.user_id])

  useEffect(() => {
    load()
  }, [load])

  async function run(order, action, question) {
    if (question && !window.confirm(question)) return
    setBusyId(order.order_id)
    setNotice(null)
    try {
      await action()
      await load()
      setNotice({ type: 'ok', text: `Order ${orderNumber(order.order_id)} was updated.` })
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
    setBusyId(null)
  }

  if (profile.account_status !== 'active') {
    return (
      <section className="dash container">
        <h1 className="dash__title">Orders</h1>
        <div className="dash-banner dash-banner--pending"><h2>Waiting for approval</h2><p>You will receive orders after an eFarm admin approves your account.</p></div>
      </section>
    )
  }
  if (state === 'loading') return <p className="page-message">Loading orders…</p>
  if (state === 'error') return <p className="page-message">Orders could not be loaded. Please refresh the page.</p>

  const shown = filter === 'All' ? orders : orders.filter((o) => o.order_status === filter)

  return (
    <section className="checkout container">
      <div className="dash-card__head">
        <h1 className="checkout__title">Orders</h1>
        <Link to="/farmer" className="btn btn--white btn--small">← Farmer Dashboard</Link>
      </div>

      <div className="order-tabs" role="tablist" aria-label="Filter orders">
        {ORDER_FILTERS.map((name) => {
          const count = name === 'All' ? orders.length : orders.filter((o) => o.order_status === name).length
          return (
            <button key={name} type="button" role="tab" aria-selected={filter === name}
              className={filter === name ? 'order-tab is-on' : 'order-tab'} onClick={() => setFilter(name)}>
              {name} ({count})
            </button>
          )
        })}
      </div>

      {notice && <p className={`dash-notice dash-notice--${notice.type}`} role="status">{notice.text}</p>}
      {shown.length === 0 && (
        <p className="dash-empty">{orders.length === 0 ? 'No orders yet. Orders appear here when buyers order your products.' : `No ${filter.toLowerCase()} orders.`}</p>
      )}

      {shown.map((order) => {
        const buyer = buyers[order.buyer_id]
        const busy = busyId === order.order_id
        const open = order.order_status === 'Pending' || order.order_status === 'Confirmed'
        return (
          <article key={order.order_id} className="order-card">
            <div className="order-card__head">
              <h2>Order {orderNumber(order.order_id)}</h2>
              <span className={`status status--${ORDER_STATUS_CLASS[order.order_status]}`}>{order.order_status}</span>
            </div>
            <p className="order-card__meta">
              <span>Placed {formatDateTime(order.order_date)}</span>
              <span>{order.delivery_option === 'Pickup' ? 'Buyer will pick up' : 'Door-to-Door Delivery (you deliver)'}</span>
              <span>
                {order.payment_method === 'COD' ? 'Cash' : 'GCash'} ·{' '}
                <span className={`status status--${order.payment_status === 'Paid' ? 'active' : 'pending'}`}>{order.payment_status}</span>
              </span>
            </p>

            <div className="buyer-box">
              {/* Contact and address saved WITH the order (newer orders); older orders fall back to the buyer's profile */}
              <p><strong>{order.contact_name || buyer?.full_name || 'Buyer'}</strong>{(order.contact_number || buyer?.contact_number) ? ` · ${order.contact_number || buyer.contact_number}` : ''}{order.contact_email ? ` · ${order.contact_email}` : ''}</p>
              {order.delivery_option === 'Farmer delivery' && (
                <p>
                  Deliver to: {order.delivery_address || buyer?.address || 'No address on file. Please contact the buyer.'}
                  {order.delivery_lat != null && <> · <a href={mapLink(order.delivery_lat, order.delivery_lng)} target="_blank" rel="noreferrer">Buyer’s pin in Google Maps ↗</a></>}
                </p>
              )}
              {order.delivery_instructions && <p>Delivery instructions: “{order.delivery_instructions}”</p>}
              {order.notes && <p>Note: “{order.notes}”</p>}
            </div>

            <ul className="order-card__items">
              {order.order_items.map((item) => (
                <li key={item.order_item_id}>
                  {item.products?.image_url ? <img src={item.products.image_url} alt="" /> : <span className="order-card__noimg" />}
                  <span className="grow">{item.products?.product_name ?? 'Product'} × {item.quantity} {item.products?.unit ?? ''}</span>
                  <span>{peso(item.unit_price)} each</span>
                  <strong>{peso(item.subtotal)}</strong>
                </li>
              ))}
            </ul>
            <p className="order-card__total">Total to receive: <strong>{peso(order.total_amount)}</strong></p>

            {order.payment_method === 'GCash' && order.order_status !== 'Cancelled' && (
              <p className="dash-help">
                {order.gcash_reference
                  ? <>GCash reference from the buyer: <strong>{order.gcash_reference}</strong>. Check it in your own GCash app before marking the order as paid.</>
                  : 'The buyer has not entered a GCash reference yet.'}
              </p>
            )}

            <div className="order-card__actions">
              {order.order_status === 'Pending' && (
                <button type="button" className="btn btn--green btn--small" disabled={busy}
                  onClick={() => run(order, () => updateOrderStatus(order.order_id, 'Confirmed'))}>Confirm order</button>
              )}
              {order.order_status === 'Confirmed' && (
                <button type="button" className="btn btn--green btn--small" disabled={busy}
                  onClick={() => run(order, () => updateOrderStatus(order.order_id, 'Completed'), `Mark ${orderNumber(order.order_id)} as completed (picked up or delivered)?`)}>
                  Mark completed
                </button>
              )}
              {order.order_status !== 'Cancelled' && order.payment_status === 'Unpaid' && (
                <button type="button" className="btn btn--yellow btn--small" disabled={busy}
                  onClick={() => run(order, () => setPaymentStatus(order.order_id, 'Paid'), `Did you receive ${peso(order.total_amount)} for ${orderNumber(order.order_id)}?`)}>
                  Mark as paid
                </button>
              )}
              {order.order_status !== 'Cancelled' && order.payment_status === 'Paid' && (
                <button type="button" className="btn btn--white btn--small" disabled={busy}
                  onClick={() => run(order, () => setPaymentStatus(order.order_id, 'Unpaid'), 'Change the payment back to Unpaid?')}>
                  Undo paid
                </button>
              )}
              {open && (
                <button type="button" className="btn btn--white btn--small" disabled={busy}
                  onClick={() => run(order, () => updateOrderStatus(order.order_id, 'Cancelled'), `Cancel ${orderNumber(order.order_id)}? The stock will be put back.`)}>
                  Cancel order
                </button>
              )}
            </div>
          </article>
        )
      })}
    </section>
  )
}
