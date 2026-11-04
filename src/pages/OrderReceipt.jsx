import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { fetchOrder, fetchPeople, orderNumber, formatDateTime, DELIVERY_LABEL, paymentLabel } from '../lib/orders'
import { peso } from '../lib/pricing'
import '../components/ConsumerPages.css'
import './OrderReceipt.css'

// e-Receipt (buyers) — /orders/receipt?id=12
// Shown only for orders the farmer (or an admin) marked as Paid. The same details as the emailed receipt,
// all read from the saved order: prices at the time of purchase, the saved delivery details and reference.
export default function OrderReceipt() {
  const [params] = useSearchParams()
  const id = Number(params.get('id'))
  const { user, profile } = useAuth()
  const [order, setOrder] = useState(null)
  const [farmer, setFarmer] = useState(null)
  const [state, setState] = useState('loading')

  useEffect(() => {
    let alive = true
    async function load() {
      if (!Number.isInteger(id) || id <= 0) return setState('missing')
      try {
        const row = await fetchOrder(id)
        if (!alive) return
        if (!row) return setState('missing')
        const people = await fetchPeople([row.farmer_id])
        if (!alive) return
        setOrder(row)
        setFarmer(people[row.farmer_id] ?? null)
        setState(row.payment_status === 'Paid' && row.order_status !== 'Cancelled' ? 'ready' : 'unpaid')
      } catch {
        if (alive) setState('error')
      }
    }
    load()
    return () => { alive = false }
  }, [id])

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Loading the receipt…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">This receipt could not be loaded. Please refresh the page.</p></div>
  if (state !== 'ready') {
    return (
      <div className="cf-page">
        <div className="cf-shell rcpt">
          <div className="cf-card od-missing">
            <h1>{state === 'missing' ? 'Receipt not found' : 'No e-receipt yet'}</h1>
            <p>{state === 'missing'
              ? 'We could not find this order in your account.'
              : 'The e-receipt is ready once the farmer confirms that your payment was received.'}</p>
            <Link to={state === 'missing' ? '/orders' : `/orders/view?id=${id}`} className="cf-btn cf-btn--primary">
              {state === 'missing' ? 'Back to My Orders' : 'Back to the order'}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const items = order.order_items
  const subtotal = items.reduce((sum, i) => sum + Number(i.subtotal), 0)
  const pickup = order.delivery_option === 'Pickup'
  const buyerName = order.contact_name || profile?.full_name || 'Buyer'

  return (
    <div className="cf-page">
      <div className="cf-shell rcpt">
        <div className="rcpt__bar no-print">
          <Link to={`/orders/view?id=${order.order_id}`} className="dp__back">← Order {orderNumber(order.order_id)}</Link>
          <button type="button" className="cf-btn cf-btn--ghost" onClick={() => window.print()}>Print / Save as PDF</button>
        </div>

        <article className="cf-card rcpt__paper" aria-labelledby="rcpt-title">
          <header className="rcpt__brand">
            <div>
              <p className="rcpt__logo">eFarm</p>
              <p className="rcpt__tag">Fresh from the farms of Sitio Gardunio, San Fabian</p>
            </div>
            <span className="pay pay--paid rcpt__paid">Paid</span>
          </header>

          <h1 id="rcpt-title" className="rcpt__title">e-Receipt</h1>
          <dl className="rcpt__facts">
            <div><dt>Receipt no.</dt><dd data-testid="receipt-no"><strong>{order.receipt_no || '—'}</strong></dd></div>
            <div><dt>Order no.</dt><dd>{orderNumber(order.order_id)}</dd></div>
            <div><dt>Order date</dt><dd>{formatDateTime(order.order_date)}</dd></div>
            <div><dt>Paid</dt><dd>{order.paid_at ? formatDateTime(order.paid_at) : '—'}</dd></div>
            <div><dt>Buyer</dt><dd>{buyerName}{user?.email && <><br /><span className="rcpt__soft">{user.email}</span></>}</dd></div>
            <div><dt>Farmer</dt><dd>{farmer?.full_name || 'Farmer'}{farmer?.farm_name && <> · {farmer.farm_name}</>}</dd></div>
            <div>
              <dt>Delivery</dt>
              <dd>{DELIVERY_LABEL[order.delivery_option] ?? order.delivery_option}{!pickup && order.delivery_address && <><br /><span className="rcpt__soft">{order.delivery_address}</span></>}</dd>
            </div>
          </dl>

          <table className="rcpt__items">
            <thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.order_item_id}>
                  <td>{i.products?.product_name ?? 'Product'}</td>
                  <td>{i.quantity} {i.products?.unit ?? ''}</td>
                  <td>{peso(i.unit_price)}</td>
                  <td>{peso(i.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="rcpt__sum">
            <div><dt>Subtotal</dt><dd>{peso(subtotal)}</dd></div>
            <div><dt>Delivery fee</dt><dd>{pickup ? 'None (pick up)' : 'Arranged with the farmer (not included)'}</dd></div>
            <div><dt>Payment method</dt><dd>{paymentLabel(order)}</dd></div>
            {order.gcash_reference && <div><dt>Reference no.</dt><dd className="rcpt__mono">{order.gcash_reference}</dd></div>}
            <div><dt>Payment status</dt><dd><span className="pay pay--paid">Paid</span></dd></div>
            <div className="rcpt__total"><dt>Total paid</dt><dd>{peso(order.total_amount)}</dd></div>
          </dl>

          <p className="rcpt__note">
            This e-receipt confirms the payment recorded on eFarm after the farmer checked it. It is not a BIR official receipt.
          </p>
        </article>
      </div>
    </div>
  )
}
