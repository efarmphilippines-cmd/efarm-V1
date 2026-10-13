import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { fetchProductsByIds } from '../lib/products'
import { placeOrder } from '../lib/orders'
import { peso } from '../lib/pricing'
import './Checkout.css'

// Checkout (buyers only; a screen not in Figma, designed in the eFarm style — decision D9).
// 1. Re-checks every cart item against the database (price, stock, still available).
// 2. The buyer chooses Pickup or Farmer delivery, and Cash on Delivery or GCash.
// 3. place_order() in the database saves one order per farm, using DATABASE prices.
// eFarm only records payments. It does not connect to GCash or move any money.
export default function Checkout() {
  const { profile, refreshProfile } = useAuth()
  const { items, replaceItems, clearCart } = useCart()
  const navigate = useNavigate()

  const [lines, setLines] = useState([])
  const [state, setState] = useState('loading')
  const [changes, setChanges] = useState([])
  const [delivery, setDelivery] = useState('Pickup')
  const [address, setAddress] = useState(profile.address ?? '')
  const [payment, setPayment] = useState('COD')
  const [notes, setNotes] = useState('')
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [busy, setBusy] = useState(false)

  // Re-check the cart against the database
  async function refresh(cartItems) {
    setState('loading')
    try {
      const fresh = await fetchProductsByIds(cartItems.map((item) => item.id))
      const notes = []
      const next = []
      for (const item of cartItems) {
        const product = fresh.find((p) => p.id === item.id)
        if (!product || product.stock === 0) {
          notes.push(`${item.name} is no longer available and was removed.`)
          continue
        }
        let quantity = item.quantity
        if (quantity > product.stock) {
          notes.push(`Only ${product.stock} ${product.unit} of ${product.name} are left, so your quantity was lowered.`)
          quantity = product.stock
        }
        if (product.finalPrice !== (item.finalPrice ?? item.price)) {
          notes.push(`The price of ${product.name} is now ${peso(product.finalPrice)} per ${product.unit}.`)
        }
        next.push({ ...product, quantity })
      }
      setChanges(notes)
      setLines(next)
      replaceItems(next)
      setState('ready')
    } catch (error) {
      setSubmitError(error.message)
      setState('error')
    }
  }

  useEffect(() => {
    refresh(items)
    // Only check once when the page opens; later checks happen after a failed order
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Group the cart by farm: each farm becomes its own order
  const farms = []
  for (const line of lines) {
    let farm = farms.find((f) => f.farmerId === line.farmerId)
    if (!farm) {
      farm = { farmerId: line.farmerId, farmName: line.farmName, lines: [], total: 0 }
      farms.push(farm)
    }
    const subtotal = Math.round(line.finalPrice * line.quantity * 100) / 100
    farm.lines.push({ ...line, subtotal })
    farm.total = Math.round((farm.total + subtotal) * 100) / 100
  }
  const grandTotal = farms.reduce((sum, farm) => Math.round((sum + farm.total) * 100) / 100, 0)

  async function handleSubmit(event) {
    event.preventDefault()
    const found = {}
    if (delivery === 'Farmer delivery' && address.trim().length < 8) found.address = 'Enter your complete delivery address (sitio, barangay, town).'
    if (notes.length > 500) found.notes = 'Keep the note under 500 characters.'
    setErrors(found)
    setSubmitError('')
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      // Save the delivery address to the buyer's profile so the farmer can see it
      if (delivery === 'Farmer delivery' && address.trim() !== (profile.address ?? '')) {
        const { error } = await supabase.from('profiles').update({ address: address.trim() }).eq('user_id', profile.user_id)
        if (error) throw error
        await refreshProfile()
      }
      const orderIds = await placeOrder({ items: lines, paymentMethod: payment, deliveryOption: delivery, notes: notes.trim() })
      clearCart()
      navigate(`/orders/confirmation?ids=${orderIds.join(',')}`, { replace: true })
    } catch (error) {
      setBusy(false)
      setSubmitError(error.message || 'The order could not be placed. Please try again.')
      refresh(lines) // stock or prices may have changed
    }
  }

  if (state === 'loading') return <p className="page-message">Checking your cart…</p>
  if (state === 'error') return <p className="page-message">Your cart could not be checked right now. Please refresh the page. ({submitError})</p>

  if (lines.length === 0) {
    return (
      <section className="checkout container">
        <h1 className="checkout__title">Checkout</h1>
        {changes.length > 0 && <ul className="checkout__changes">{changes.map((c) => <li key={c}>{c}</li>)}</ul>}
        <p>Your cart is empty.</p>
        <Link to="/products" className="btn btn--yellow">Browse Products</Link>
      </section>
    )
  }

  return (
    <section className="checkout container">
      <h1 className="checkout__title">Checkout</h1>

      {changes.length > 0 && (
        <div className="checkout__changes" role="status">
          <strong>We updated your cart:</strong>
          <ul>{changes.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}

      <form className="checkout__grid" onSubmit={handleSubmit} noValidate>
        <div>
          <fieldset className="checkout__box">
            <legend>1. How will you get your order?</legend>
            <label className={delivery === 'Pickup' ? 'choice is-on' : 'choice'}>
              <input type="radio" name="delivery" value="Pickup" checked={delivery === 'Pickup'} onChange={() => setDelivery('Pickup')} />
              <span><strong>Pick up at the farm</strong><small>The farmer will tell you when it is ready.</small></span>
            </label>
            <label className={delivery === 'Farmer delivery' ? 'choice is-on' : 'choice'}>
              <input type="radio" name="delivery" value="Farmer delivery" checked={delivery === 'Farmer delivery'} onChange={() => setDelivery('Farmer delivery')} />
              <span><strong>Farmer delivery</strong><small>The farmer arranges delivery to your address.</small></span>
            </label>
            {delivery === 'Farmer delivery' && (
              <div className="dash-field">
                <label htmlFor="co-address">Delivery address</label>
                <textarea id="co-address" rows="2" value={address} onChange={(e) => setAddress(e.target.value)}
                  placeholder="Sitio, Barangay, Town" aria-invalid={Boolean(errors.address)} />
                {errors.address && <p className="dash-field__error">{errors.address}</p>}
                <p className="dash-help">This is saved to My Account and shared only with the farmers you order from.</p>
              </div>
            )}
          </fieldset>

          <fieldset className="checkout__box">
            <legend>2. How will you pay?</legend>
            <label className={payment === 'COD' ? 'choice is-on' : 'choice'}>
              <input type="radio" name="payment" value="COD" checked={payment === 'COD'} onChange={() => setPayment('COD')} />
              <span><strong>Cash on Delivery / Pickup</strong><small>Pay the farmer in cash when you receive your order.</small></span>
            </label>
            <label className={payment === 'GCash' ? 'choice is-on' : 'choice'}>
              <input type="radio" name="payment" value="GCash" checked={payment === 'GCash'} onChange={() => setPayment('GCash')} />
              <span>
                <strong>GCash</strong>
                <small>After placing the order, you will see the farmer’s GCash number. Pay in your own GCash app, then type the reference number so the farmer can check it.</small>
              </span>
            </label>
            <p className="dash-help">eFarm records your payment choice only. It does not process GCash payments or hold any money.</p>
          </fieldset>

          <fieldset className="checkout__box">
            <legend>3. Note to the farmer (optional)</legend>
            <textarea className="checkout__notes" rows="2" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Please call before delivering." aria-label="Note to the farmer" />
            {errors.notes && <p className="dash-field__error">{errors.notes}</p>}
          </fieldset>
        </div>

        <aside className="checkout__summary">
          <h2>Order summary</h2>
          {farms.length > 1 && <p className="dash-help">Your cart has products from {farms.length} farms, so it becomes {farms.length} orders (one per farm).</p>}
          {farms.map((farm) => (
            <div key={farm.farmerId} className="checkout__farm">
              <h3>{farm.farmName}</h3>
              <ul>
                {farm.lines.map((line) => (
                  <li key={line.id}>
                    <span>{line.name} × {line.quantity} {line.unit}</span>
                    <span>{peso(line.subtotal)}</span>
                  </li>
                ))}
              </ul>
              <p className="checkout__farm-total"><span>Subtotal</span><span>{peso(farm.total)}</span></p>
            </div>
          ))}
          <p className="checkout__total"><span>Total</span><strong>{peso(grandTotal)}</strong></p>
          <p className="dash-help">Final prices are confirmed by the database when you place the order.</p>
          {submitError && <p className="dash-notice dash-notice--error" role="alert">{submitError}</p>}
          <button type="submit" className="btn btn--green checkout__place" disabled={busy}>
            {busy ? 'Placing order…' : `Place order${farms.length > 1 ? 's' : ''}`}
          </button>
          <Link to="/cart" className="checkout__back">← Back to cart</Link>
        </aside>
      </form>
    </section>
  )
}
