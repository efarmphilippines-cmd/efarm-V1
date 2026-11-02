import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import OrderCard from '../components/OrderCard'
import { fetchOrdersByIds, fetchPeople, orderNumber } from '../lib/orders'
import './Checkout.css'
import './Dashboard.css'

// Order confirmation (buyers). Address: /orders/confirmation?ids=12,13
// The database only returns orders that belong to the logged-in buyer.
export default function OrderConfirmation() {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const profileNote = location.state?.profileNote
  const ids = (searchParams.get('ids') || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0)
  const idsKey = ids.join(',')

  const [orders, setOrders] = useState([])
  const [farmers, setFarmers] = useState({})
  const [state, setState] = useState('loading')

  const load = useCallback(async () => {
    const list = idsKey ? idsKey.split(',').map(Number) : []
    if (list.length === 0) {
      setState('missing')
      return
    }
    try {
      const rows = await fetchOrdersByIds(list)
      const people = await fetchPeople([...new Set(rows.map((o) => o.farmer_id))])
      setOrders(rows)
      setFarmers(people)
      setState(rows.length ? 'ready' : 'missing')
    } catch {
      setState('error')
    }
  }, [idsKey])

  useEffect(() => {
    load()
  }, [load])

  if (state === 'loading') return <p className="page-message">Loading your order…</p>
  if (state === 'error') return <p className="page-message">Your order was saved, but it could not be shown right now. Please refresh the page.</p>
  if (state === 'missing') {
    return (
      <div className="page-message">
        <p>We could not find that order.</p>
        <Link to="/products" className="btn btn--yellow">Browse Products</Link>
      </div>
    )
  }

  const hasGcash = orders.some((o) => o.payment_method === 'GCash' && !o.gcash_reference)

  return (
    <section className="checkout container">
      <h1 className="checkout__title">Thank you for your order!</h1>
      <div className="confirm__hero" role="status">
        <h2>{orders.length > 1 ? `${orders.length} orders were placed` : `Order ${orderNumber(orders[0].order_id)} was placed`}</h2>
        <p>
          {orders.length > 1 ? 'Each farm received its own order. ' : ''}
          The farmer will confirm your order soon. Its status is <strong>Pending</strong> until then.
          {hasGcash ? ' To pay with GCash, follow the steps in the blue box below.' : ''}
        </p>
      </div>

      {profileNote && <p className="dash-notice dash-notice--error" role="status">{profileNote}</p>}

      {orders.map((order) => (
        <OrderCard key={order.order_id} order={order} farmer={farmers[order.farmer_id]} onChanged={load} />
      ))}

      <p>
        <Link to="/products" className="btn btn--yellow">Continue Shopping</Link>{' '}
        <Link to="/orders" className="btn btn--white">View My Orders</Link>
      </p>
    </section>
  )
}
