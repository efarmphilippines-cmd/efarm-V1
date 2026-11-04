import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { fetchOrdersByIds, fetchPeople, orderNumber, formatDateTime, DELIVERY_LABEL, paymentLabel } from '../lib/orders'
import { peso } from '../lib/pricing'
import { StatusBadge, PaymentBadge, GcashBox } from '../components/OrderBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'

// Thank You page (buyers) — /orders/confirmation?ids=12,13
// Shown only for orders the DATABASE returns for this buyer (so only after they were really saved).
// Payment is never shown as done unless the order's payment_status is Paid.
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

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading your order…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">Your order was saved, but it could not be shown right now. Please open My Orders.</p></div>
  if (state === 'missing') {
    return (
      <div className="cf-page">
        <div className="cf-shell ty">
          <div className="cf-card ty__card">
            <h1>We could not find that order</h1>
            <p className="ty__lead">It may belong to another account, or the link is incomplete.</p>
            <div className="ty__actions">
              <Link to="/orders" className="cf-btn cf-btn--primary">View My Orders</Link>
              <Link to="/products" className="cf-btn cf-btn--ghost">Browse Products</Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const total = orders.reduce((sum, o) => sum + Number(o.total_amount), 0)
  const many = orders.length > 1

  return (
    <div className="cf-page">
      <div className="cf-shell ty">
        <div className="cf-card ty__card">
          <div className="ty__hero" role="status">
            <span className="ty__icon" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            </span>
            <h1>Thank You for Your Order!</h1>
            <p className="ty__lead">
              {many ? `${orders.length} orders were placed: each farm received its own order.` : `Order ${orderNumber(orders[0].order_id)} was placed and sent to the farm.`}{' '}
              New orders stay <strong>Pending</strong> until the farmer confirms. Each order’s current status is shown below.
            </p>
          </div>

          {profileNote && <p className="cf-note cf-note--error">{profileNote}</p>}

          <ul className="ty__orders">
            {orders.map((order) => {
              const farmer = farmers[order.farmer_id]
              const farmName = farmer?.farm_name || farmer?.full_name || 'Farm'
              const names = order.order_items.map((i) => `${i.products?.product_name ?? 'Product'} × ${i.quantity} ${i.products?.unit ?? ''}`.trim())
              return (
                <li key={order.order_id} className="ty-order">
                  <div className="ty-order__head">
                    <div>
                      <strong>Order {orderNumber(order.order_id)}</strong>
                      <span>{formatDateTime(order.order_date)} · {farmName}</span>
                    </div>
                    <StatusBadge status={order.order_status} />
                  </div>
                  <p className="ty-order__items">{names.join(', ')}</p>
                  <dl className="ty-order__facts">
                    <div><dt>Delivery</dt><dd>{DELIVERY_LABEL[order.delivery_option] ?? order.delivery_option}</dd></div>
                    <div><dt>Payment</dt><dd>{paymentLabel(order)} · <PaymentBadge status={order.payment_status} order={order} /></dd></div>
                    <div><dt>Total</dt><dd><strong>{peso(order.total_amount)}</strong></dd></div>
                  </dl>
                  {order.payment_status !== 'Paid' && (
                    <p className="cf-hint ty-order__pay">
                      {order.payment_method === 'GCash'
                        ? 'Payment pending: send your GCash payment, then enter the reference number below.'
                        : `Payment pending: pay ${farmName} in cash when you ${order.delivery_option === 'Pickup' ? 'pick up' : 'receive'} your order.`}
                    </p>
                  )}
                  <GcashBox order={order} farmer={farmer} onChanged={load} />
                  <Link to={`/orders/view?id=${order.order_id}`} className="cf-link ty-order__view">View order details</Link>
                </li>
              )
            })}
          </ul>

          {many && <p className="ty__total"><span>Total for all orders</span><strong>{peso(total)}</strong></p>}

          <div className="ty__actions">
            <Link to="/orders" className="cf-btn cf-btn--primary">View My Orders</Link>
            <Link to="/products" className="cf-btn cf-btn--ghost">Continue Shopping</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
