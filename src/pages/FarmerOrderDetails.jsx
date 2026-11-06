import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchOrder, fetchPeople, orderNumber, formatDateTime, paymentLabel } from '../lib/orders'
import { peso } from '../lib/pricing'
import { mapLink } from '../lib/mapbox'
import { StatusBadge, PaymentBadge, OrderTimeline } from '../components/OrderBits'
import FarmerNav from '../components/FarmerNav'
import { OrderRefundNote } from '../components/RefundBits'
import FarmerOrderActions from '../components/FarmerOrderActions'
import { PaymentReview, ReceiptStatus, PaymentHistory, verifiedByText } from '../components/PaymentReview'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'
import '../components/FarmerPages.css'

// Order Details for FARMERS — /farmer/orders/view?id=12
// The database only returns an order to the farm it belongs to (RLS), so another farmer's
// order shows "Order not found". Contact and address are the ones saved WITH the order;
// older orders fall back to the buyer's profile (the farmer may read it because they share the order).
export default function FarmerOrderDetails() {
  const { profile } = useAuth()
  const [searchParams] = useSearchParams()
  const id = Number(searchParams.get('id'))
  const [order, setOrder] = useState(null)
  const [buyer, setBuyer] = useState(null)
  const [state, setState] = useState('loading')
  const [notice, setNotice] = useState(null)

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) {
      setState('missing')
      return
    }
    try {
      const row = await fetchOrder(id)
      if (!row || row.farmer_id !== profile.user_id) {
        setState('missing')
        return
      }
      const people = await fetchPeople([row.buyer_id])
      setOrder(row)
      setBuyer(people[row.buyer_id] ?? null)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [id, profile.user_id])

  useEffect(() => {
    load()
  }, [load])

  // Opened from a payment notification (…&focus=payment): scroll to the Payment section once
  const focus = searchParams.get('focus')
  useEffect(() => {
    if (state === 'ready' && focus === 'payment') document.getElementById('fod-payment')?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [state, focus])

  const shell = (children) => (
    <div className="cf-page fm">
      <div className="cf-shell fm__shell od">
        <FarmerNav />
        {children}
      </div>
    </div>
  )

  if (state === 'loading') return shell(<p className="page-message">Loading the order…</p>)
  if (state === 'error') return shell(<p className="page-message">This order could not be loaded. Please refresh the page.</p>)
  if (state === 'missing') {
    return shell(
      <div className="cf-card od-missing">
        <h1>Order not found</h1>
        <p>This order is not one of your farm’s orders.</p>
        <Link to="/farmer/orders" className="cf-btn cf-btn--primary">Back to Orders</Link>
      </div>,
    )
  }

  const doorToDoor = order.delivery_option === 'Farmer delivery'
  const subtotal = order.order_items.reduce((sum, i) => sum + Number(i.subtotal), 0)
  const name = order.contact_name || buyer?.full_name || 'Buyer'
  const phone = order.contact_number || buyer?.contact_number
  const email = order.contact_email || buyer?.email
  const address = order.delivery_address || buyer?.address

  return shell(
    <>
      <Link to="/farmer/orders" className="dp__back od__back">← Orders</Link>
      <header className="od__head">
        <div>
          <h1>Order {orderNumber(order.order_id)}</h1>
          <p>Placed {formatDateTime(order.order_date)} · {name}</p>
        </div>
        <div className="od__status">
          <StatusBadge status={order.order_status} />
          <span className="od__hint">{FARMER_HINT[order.order_status]}</span>
        </div>
      </header>

      {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}
      <OrderRefundNote orderId={order.order_id} viewer="farmer" />

      <div className="od__grid">
        <div className="od__main">
          <section className="cf-card" aria-labelledby="fod-items">
            <h2 id="fod-items" className="od__title">Products ordered</h2>
            <ul className="od-items">
              {order.order_items.map((item) => (
                <li key={item.order_item_id}>
                  {item.products?.image_url ? <img src={item.products.image_url} alt="" /> : <span className="od-items__none" aria-hidden="true" />}
                  <div className="od-items__text">
                    <strong>{item.products?.product_name ?? 'Product'}</strong>
                    <span>{item.quantity} {item.products?.unit ?? ''} × {peso(item.unit_price)}</span>
                  </div>
                  <span className="od-items__sub">{peso(item.subtotal)}</span>
                </li>
              ))}
            </ul>
            <p className="cf-hint">Prices are the prices when the buyer ordered.</p>
          </section>

          <section className="cf-card" aria-labelledby="fod-contact">
            <h2 id="fod-contact" className="od__title">Buyer contact</h2>
            <dl className="od-facts">
              <div><dt>Name</dt><dd>{name}</dd></div>
              <div><dt>Contact number</dt><dd>{phone ? <a href={`tel:${phone}`}>{phone}</a> : 'Not given'}</dd></div>
              {email && <div><dt>Email</dt><dd>{email}</dd></div>}
            </dl>
            {!order.contact_name && <p className="cf-hint">Older order: these details come from the buyer’s profile.</p>}
          </section>

          <section className="cf-card" aria-labelledby="fod-delivery">
            <h2 id="fod-delivery" className="od__title">{doorToDoor ? 'Door-to-Door Delivery (you deliver)' : 'Pick Up at the Farm'}</h2>
            {doorToDoor ? (
              <dl className="od-facts">
                <div><dt>Deliver to</dt><dd>{address || 'No address saved. Please contact the buyer.'}</dd></div>
                <div>
                  <dt>Map pin</dt>
                  <dd>
                    {order.delivery_lat != null ? (
                      <>
                        <a href={mapLink(order.delivery_lat, order.delivery_lng)} target="_blank" rel="noreferrer">Open the buyer’s pin in Google Maps ↗</a>
                        <span className="od-coords">{Number(order.delivery_lat).toFixed(6)}, {Number(order.delivery_lng).toFixed(6)}</span>
                      </>
                    ) : 'The buyer did not confirm a map pin'}
                  </dd>
                </div>
                {order.delivery_instructions && <div><dt>Instructions</dt><dd>{order.delivery_instructions}</dd></div>}
                <div><dt>Delivery fee</dt><dd>Arrange it with the buyer (not added by eFarm)</dd></div>
              </dl>
            ) : (
              <dl className="od-facts">
                <div><dt>Pickup at</dt><dd>{[profile.farm_name, profile.farm_location].filter(Boolean).join(' · ') || 'Your farm (add your farm location in My Profile)'}</dd></div>
                {order.notes && <div><dt>Buyer’s note</dt><dd>{order.notes}</dd></div>}
              </dl>
            )}
          </section>
        </div>

        <aside className="od__side">
          <section className="cf-card od-pay" aria-labelledby="fod-payment">
            <h2 id="fod-payment" className="od__title">Payment</h2>
            <dl className="dp-rows">
              <div><dt>Subtotal</dt><dd>{peso(subtotal)}</dd></div>
              <div><dt>Method</dt><dd>{paymentLabel(order)}</dd></div>
              <div><dt>Status</dt><dd><PaymentBadge status={order.payment_status} order={order} /></dd></div>
              {order.payment_method === 'GCash' && (
                <div><dt>GCash reference</dt><dd>{order.gcash_reference || <span className="dp-rows__soft">Not sent yet</span>}</dd></div>
              )}
              <div className="dp-rows__total"><dt>Amount to receive</dt><dd>{peso(order.total_amount)}</dd></div>
            </dl>
            {verifiedByText(order, profile?.user_id) && <p className="cf-hint fod-verified">{verifiedByText(order, profile?.user_id)}</p>}
            {order.payment_method === 'GCash' && order.gcash_reference && (
              <PaymentReview order={order} />
            )}
            {order.payment_method === 'GCash' && order.gcash_reference && order.payment_status === 'Unpaid' && order.order_status !== 'Cancelled' && (
              <p className="cf-hint">Check this reference in your own GCash app before marking the order as paid. Sending a reference does not mean the money arrived.</p>
            )}
            <ReceiptStatus order={order} onChanged={load} onResult={setNotice} />
            {order.payment_method === 'GCash' && <PaymentHistory order={order} viewer="farmer" />}
            <div className="od-actions fo-actions fo-actions--side">
              <FarmerOrderActions order={order} onResult={setNotice} onChanged={load} />
            </div>
          </section>

          <section className="cf-card" aria-labelledby="fod-progress">
            <h2 id="fod-progress" className="od__title">Order progress</h2>
            <OrderTimeline order={order} viewer="farmer" />
          </section>
        </aside>
      </div>
    </>,
  )
}

const FARMER_HINT = {
  Pending: 'Review and confirm this order',
  Confirmed: 'Prepare the order for pickup or delivery',
  Completed: 'Picked up or delivered',
  Cancelled: 'This order was cancelled',
}
