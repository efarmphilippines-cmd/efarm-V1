import { useState } from 'react'
import { peso } from '../lib/pricing'
import { orderNumber, formatDateTime, setGcashReference, DELIVERY_LABEL } from '../lib/orders'
import { mapLink } from '../lib/mapbox'

// One order, as the BUYER sees it (used by Order Confirmation and My Orders).
// farmer: { farm_name, full_name, contact_number, farm_location } of the farm that received the order.
export const ORDER_STATUS_CLASS = { Pending: 'pending', Confirmed: 'active', Completed: 'active', Cancelled: 'rejected' }

export default function OrderCard({ order, farmer, onChanged, children }) {
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const farmName = farmer?.farm_name || farmer?.full_name || 'the farm'
  const needsGcash = order.payment_method === 'GCash' && order.payment_status === 'Unpaid' && order.order_status !== 'Cancelled'

  async function saveReference(event) {
    event.preventDefault()
    if (!/^[0-9A-Za-z-]{6,30}$/.test(reference.trim())) {
      setError('Enter the reference number from your GCash receipt (6 to 30 letters or numbers).')
      return
    }
    setBusy(true)
    setError('')
    try {
      await setGcashReference(order.order_id, reference)
      setReference('')
      onChanged?.()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <article className="order-card" id={`order-${order.order_id}`}>
      <div className="order-card__head">
        <h2>Order {orderNumber(order.order_id)} · {farmName}</h2>
        <span className={`status status--${ORDER_STATUS_CLASS[order.order_status]}`}>{order.order_status}</span>
      </div>
      <p className="order-card__meta">
        <span>Placed {formatDateTime(order.order_date)}</span>
        <span>{DELIVERY_LABEL[order.delivery_option] ?? order.delivery_option}</span>
        <span>{order.payment_method === 'COD' ? 'Cash on Delivery / Pickup' : 'GCash'} · {order.payment_status}</span>
        {farmer?.farm_location && <span>Farm: {farmer.farm_location}</span>}
      </p>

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
      {(order.contact_name || order.delivery_address || order.delivery_instructions) && (
        <dl className="order-card__delivery">
          {order.contact_name && <div><dt>Contact</dt><dd>{order.contact_name} · {order.contact_number}{order.contact_email ? ` · ${order.contact_email}` : ''}</dd></div>}
          {order.delivery_address && (
            <div>
              <dt>Deliver to</dt>
              <dd>
                {order.delivery_address}
                {order.delivery_lat != null && <> · <a href={mapLink(order.delivery_lat, order.delivery_lng)} target="_blank" rel="noreferrer">Open pin in Google Maps ↗</a></>}
              </dd>
            </div>
          )}
          {order.delivery_instructions && <div><dt>Instructions</dt><dd>{order.delivery_instructions}</dd></div>}
        </dl>
      )}
      {order.notes && <p className="dash-help">Your note: {order.notes}</p>}
      <p className="order-card__total">Total: <strong>{peso(order.total_amount)}</strong></p>

      {needsGcash && (
        <div className="gcash-box">
          {order.gcash_reference ? (
            <p>
              GCash reference <strong>{order.gcash_reference}</strong> sent. {farmName} will check it and mark the order as Paid.
            </p>
          ) : (
            <>
              <h3>Pay with GCash</h3>
              <ol>
                <li>
                  Open your GCash app and send <strong>{peso(order.total_amount)}</strong> to {farmName}
                  {farmer?.contact_number ? <> at <strong>{farmer.contact_number}</strong></> : ' (the farmer will message you their GCash number)'}.
                </li>
                <li>Copy the reference number from your GCash receipt and type it below.</li>
              </ol>
              <form onSubmit={saveReference} noValidate>
                <label className="sr-only" htmlFor={`ref-${order.order_id}`}>GCash reference number</label>
                <input id={`ref-${order.order_id}`} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="GCash reference number" inputMode="numeric" />
                <button type="submit" className="btn btn--green btn--small" disabled={busy}>{busy ? 'Saving…' : 'Submit reference'}</button>
              </form>
              {error && <p className="dash-field__error">{error}</p>}
              <p className="dash-help">eFarm only records this number. Always check the name before sending money in GCash.</p>
            </>
          )}
        </div>
      )}
      {children}
    </article>
  )
}
