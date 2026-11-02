import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OrderCard from '../components/OrderCard'
import { useAuth } from '../context/AuthContext'
import { fetchMyOrders, fetchPeople, updateOrderStatus, orderNumber, ORDER_FILTERS } from '../lib/orders'
import './Checkout.css'
import './Dashboard.css'

// My Orders (buyers): order history and status. A Pending order can still be cancelled.
export default function MyOrders() {
  const { profile } = useAuth()
  const [orders, setOrders] = useState([])
  const [farmers, setFarmers] = useState({})
  const [state, setState] = useState('loading')
  const [filter, setFilter] = useState('All')
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  // /orders?order=12 (from a notification): show that order and briefly highlight it
  const [searchParams] = useSearchParams()
  const focusId = Number(searchParams.get('order')) || null

  const load = useCallback(async () => {
    try {
      const rows = await fetchMyOrders('buyer', profile.user_id)
      setFarmers(await fetchPeople([...new Set(rows.map((o) => o.farmer_id))]))
      setOrders(rows)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [profile.user_id])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (state !== 'ready' || !focusId) return
    setFilter('All')
    const timer = setTimeout(() => {
      const card = document.getElementById(`order-${focusId}`)
      if (!card) return
      card.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      card.classList.add('is-highlighted')
      setTimeout(() => card.classList.remove('is-highlighted'), 2600)
    }, 60)
    return () => clearTimeout(timer)
  }, [state, focusId])

  async function cancel(order) {
    if (!window.confirm(`Cancel order ${orderNumber(order.order_id)}?`)) return
    setBusyId(order.order_id)
    setNotice(null)
    try {
      await updateOrderStatus(order.order_id, 'Cancelled')
      setNotice({ type: 'ok', text: `Order ${orderNumber(order.order_id)} was cancelled.` })
      await load()
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
    setBusyId(null)
  }

  if (state === 'loading') return <p className="page-message">Loading your orders…</p>
  if (state === 'error') return <p className="page-message">Your orders could not be loaded. Please refresh the page.</p>

  const shown = filter === 'All' ? orders : orders.filter((o) => o.order_status === filter)

  return (
    <section className="checkout container">
      <h1 className="checkout__title">My Orders</h1>

      {orders.length === 0 ? (
        <div className="dash-card">
          <p className="dash-empty">You have no orders yet.</p>
          <Link to="/products" className="btn btn--yellow">Browse Products</Link>
        </div>
      ) : (
        <>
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
          {shown.length === 0 && <p className="dash-empty">No {filter.toLowerCase()} orders.</p>}

          {shown.map((order) => (
            <OrderCard key={order.order_id} order={order} farmer={farmers[order.farmer_id]} onChanged={load}>
              {order.order_status === 'Pending' && (
                <div className="order-card__actions">
                  <button type="button" className="btn btn--white btn--small" disabled={busyId === order.order_id} onClick={() => cancel(order)}>
                    Cancel order
                  </button>
                  <span className="dash-help">You can cancel until the farmer confirms the order.</span>
                </div>
              )}
              {order.order_status === 'Confirmed' && (
                <p className="dash-help">The farmer confirmed your order. To change it now, contact {farmers[order.farmer_id]?.farm_name || 'the farmer'}{farmers[order.farmer_id]?.contact_number ? ` at ${farmers[order.farmer_id].contact_number}` : ''}.</p>
              )}
            </OrderCard>
          ))}
        </>
      )}
    </section>
  )
}
