import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { fetchOrder, fetchPeople, cancelOrder, confirmReceived, orderNumber, formatDateTime, DELIVERY_LABEL, paymentLabel, STATUS_HINT } from '../lib/orders'
import { peso } from '../lib/pricing'
import { mapLink } from '../lib/mapbox'
import ConfirmDialog from '../components/ConfirmDialog'
import { PaymentHistory } from '../components/PaymentReview'
import { RateOrder } from '../components/Reviews'
import { useAuth } from '../context/AuthContext'
import { StatusBadge, PaymentBadge, GcashBox, RepurchaseButton, OrderTimeline } from '../components/OrderBits'
import '../components/ConsumerForms.css'
import '../components/ConsumerPages.css'

// Order Details (buyers) — /orders/view?id=12 — for EVERY status.
// Everything shown comes from what was saved WITH the order: item prices at the time of purchase,
// the contact details and address used for that order, the confirmed map pin and the real event times.
// (The database only returns the order to its own buyer.)
export default function OrderDetails() {
  const [searchParams] = useSearchParams()
  const id = Number(searchParams.get('id'))
  const [order, setOrder] = useState(null)
  const [farmer, setFarmer] = useState(null)
  const [state, setState] = useState('loading')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const { profile } = useAuth()

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) {
      setState('missing')
      return
    }
    try {
      const row = await fetchOrder(id)
      if (!row) {
        setState('missing')
        return
      }
      const people = await fetchPeople([row.farmer_id])
      setOrder(row)
      setFarmer(people[row.farmer_id] ?? null)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  async function cancel() {
    setBusy(true)
    setNotice(null)
    try {
      await cancelOrder(order.order_id)
      setNotice({ type: 'ok', text: 'Your order was cancelled.' })
      await load()
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
    setBusy(false)
    setCancelOpen(false)
  }

  async function receive() {
    setBusy(true)
    setNotice(null)
    try {
      await confirmReceived(order.order_id)
      setNotice({ type: 'ok', text: 'Thank you! Your order is now completed.' })
      await load()
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
    setBusy(false)
    setReceiveOpen(false)
  }

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading the order…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">This order could not be loaded. Please refresh the page.</p></div>
  if (state === 'missing') {
    return (
      <div className="cf-page">
        <div className="cf-shell od">
          <div className="cf-card od-missing">
            <h1>Order not found</h1>
            <p>We could not find this order in your account.</p>
            <Link to="/orders" className="cf-btn cf-btn--primary">Back to My Orders</Link>
          </div>
        </div>
      </div>
    )
  }

  const farmName = farmer?.farm_name || farmer?.full_name || 'the farm'
  const doorToDoor = order.delivery_option === 'Farmer delivery'
  const subtotal = order.order_items.reduce((sum, i) => sum + Number(i.subtotal), 0)

  return (
    <div className="cf-page">
      <div className="cf-shell od">
        <Link to="/orders" className="dp__back od__back">← My Orders</Link>
        <header className="od__head">
          <div>
            <h1>Order {orderNumber(order.order_id)}</h1>
            <p>Placed {formatDateTime(order.order_date)} · {farmName}</p>
          </div>
          <div className="od__status">
            <StatusBadge status={order.order_status} />
            <span className="od__hint">{STATUS_HINT[order.order_status]}</span>
            {order.order_status === 'Cancelled' && order.cancel_reason && <span className="od__hint od__reason">Reason: {order.cancel_reason}</span>}
          </div>
        </header>

        {notice && <p className={`cf-note cf-note--${notice.type}`} role="status">{notice.text}</p>}

        <div className="od__grid">
          <div className="od__main">
            {order.order_status === 'HandedOver' && (
              <section className="cf-card od-receive" aria-labelledby="od-receive-title">
                <div>
                  <h2 id="od-receive-title">Did you receive your order?</h2>
                  <p>{farmer?.farm_name || 'The farm'} marked it as {order.delivery_option === 'Pickup' ? 'picked up' : 'delivered'}{order.handed_over_at ? ` on ${formatDateTime(order.handed_over_at)}` : ''}. Please check your products, then confirm.</p>
                </div>
                <div className="od-receive__actions">
                  <button type="button" className="cf-btn cf-btn--primary" onClick={() => setReceiveOpen(true)}>Confirm Order Received</button>
                  <Link to={`/account/reports?new=1&order=${order.order_id}&category=not_received`} className="cf-link od-receive__no">I did not receive this order</Link>
                </div>
              </section>
            )}
            {order.order_status === 'Completed' && profile && <RateOrder order={order} buyerId={profile.user_id} focus={searchParams.get('focus') === 'reviews'} />}
            {order.payment_method === 'GCash' && order.payment_status !== 'Paid' && order.order_status !== 'Cancelled' && (
              <div className="cf-card od-paybox"><GcashBox order={order} farmer={farmer} onChanged={load} /></div>
            )}
            <section className="cf-card" aria-labelledby="od-items">
              <h2 id="od-items" className="od__title">Items ordered</h2>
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
              <p className="cf-hint">Prices shown are the prices when you ordered.</p>
            </section>

            <section className="cf-card" aria-labelledby="od-delivery">
              <h2 id="od-delivery" className="od__title">{DELIVERY_LABEL[order.delivery_option] ?? order.delivery_option}</h2>
              {doorToDoor ? (
                <dl className="od-facts">
                  <div><dt>Deliver to</dt><dd>{order.delivery_address || 'No address was saved with this order (older order).'}</dd></div>
                  <div>
                    <dt>Map pin</dt>
                    <dd>
                      {order.delivery_lat != null ? (
                        <>
                          <a href={mapLink(order.delivery_lat, order.delivery_lng)} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
                          <span className="od-coords">{Number(order.delivery_lat).toFixed(6)}, {Number(order.delivery_lng).toFixed(6)}</span>
                        </>
                      ) : 'No map pin was confirmed for this order'}
                    </dd>
                  </div>
                  {order.delivery_instructions && <div><dt>Instructions</dt><dd>{order.delivery_instructions}</dd></div>}
                </dl>
              ) : (
                <dl className="od-facts">
                  <div><dt>Pick up at</dt><dd><strong>{farmName}</strong>{farmer?.farm_location ? ` · ${farmer.farm_location}` : ' · The farmer has not added a farm location. They will contact you with pickup details.'}</dd></div>
                  {order.notes && <div><dt>Your note</dt><dd>{order.notes}</dd></div>}
                </dl>
              )}
            </section>

            <section className="cf-card" aria-labelledby="od-contact">
              <h2 id="od-contact" className="od__title">Contact information</h2>
              {order.contact_name ? (
                <dl className="od-facts">
                  <div><dt>Full name</dt><dd>{order.contact_name}</dd></div>
                  <div><dt>Contact number</dt><dd>{order.contact_number}</dd></div>
                  <div><dt>Email</dt><dd>{order.contact_email}</dd></div>
                </dl>
              ) : (
                <p className="cf-hint">This older order was placed before contact details were saved with each order.</p>
              )}
              {farmer?.contact_number && order.order_status !== 'Cancelled' && (
                <p className="cf-hint od__farm-contact">Questions? Contact {farmName} at {farmer.contact_number}.</p>
              )}
            </section>
          </div>

          <aside className="od__side">
            <section className="cf-card" aria-labelledby="od-progress">
              <h2 id="od-progress" className="od__title">Order progress</h2>
              <OrderTimeline order={order} />
            </section>

            <section className="cf-card od-pay" aria-labelledby="od-payment">
              <h2 id="od-payment" className="od__title">Payment summary</h2>
              <dl className="dp-rows">
                <div><dt>Subtotal</dt><dd>{peso(subtotal)}</dd></div>
                <div><dt>Delivery fee</dt><dd className="dp-rows__soft">{doorToDoor ? 'Arranged with farmer' : 'None (pick up)'}</dd></div>
                <div><dt>Payment method</dt><dd>{paymentLabel(order)}</dd></div>
                <div><dt>Payment status</dt><dd><PaymentBadge status={order.payment_status} order={order} /></dd></div>
                {order.gcash_reference && <div><dt>GCash reference</dt><dd>{order.gcash_reference}</dd></div>}
                <div className="dp-rows__total"><dt>Total</dt><dd>{peso(order.total_amount)}</dd></div>
              </dl>
              {order.payment_method === 'GCash' && <PaymentHistory order={order} viewer="buyer" />}
              {order.payment_status === 'Paid' && (
                <Link to={`/orders/receipt?id=${order.order_id}`} className="cf-btn cf-btn--ghost od-receipt-link">View e-receipt{order.receipt_no ? ` (${order.receipt_no})` : ''}</Link>
              )}
              <div className="od-actions">
                <RepurchaseButton order={order} />
                {order.order_status === 'Pending' && (
                  <button type="button" className="cf-btn cf-btn--ghost od-actions__cancel" onClick={() => setCancelOpen(true)}>Cancel order</button>
                )}
              </div>
              {order.order_status === 'Pending' && <p className="cf-hint">You can cancel until the farmer confirms the order.</p>}
              <p className="cf-hint od-policy-link"><Link to={`/account/reports?new=1&order=${order.order_id}`}>Report a problem</Link> · <Link to="/policy/cancellation">Cancellation Policy</Link>{order.policy_version ? ` (you accepted version ${order.policy_version})` : ''}</p>
            </section>
          </aside>
        </div>
      </div>

      <ConfirmDialog
        open={receiveOpen}
        busy={busy}
        title="Confirm you received your order?"
        text={`Only confirm if you have all the products of ${orderNumber(order.order_id)}. The order will be completed and you can rate the products.`}
        confirmLabel="Yes, I received it"
        busyLabel="Saving…"
        cancelLabel="Not yet"
        onConfirm={receive}
        onCancel={() => !busy && setReceiveOpen(false)}
      />
      <ConfirmDialog
        open={cancelOpen}
        busy={busy}
        title="Cancel this order?"
        text={`Order ${orderNumber(order.order_id)} will be cancelled and the farmer will no longer prepare it.`}
        confirmLabel="Yes, cancel order"
        busyLabel="Cancelling…"
        cancelLabel="Keep order"
        onConfirm={cancel}
        onCancel={() => !busy && setCancelOpen(false)}
      />
    </div>
  )
}
