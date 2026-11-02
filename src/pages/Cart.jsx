import { Link } from 'react-router'
import { useCart } from '../context/CartContext'
import { discountedPrice, peso } from '../lib/pricing'
import { CROPS } from '../data/products'
import './Cart.css'

// Cart page (UI refresh). There is no Cart frame in Figma (decision D9: designed in the same style).
// Items are grouped by farm, because checkout sends one order to each farm (place_order in the database).
// "Proceed to Checkout" opens /checkout, which re-checks prices and stock in the database.
// No delivery fee, tax or discount code is added here: none exist in eFarm.
export default function Cart() {
  const { items, count, setQuantity, removeItem } = useCart()

  const lines = items.map((item) => {
    const unitPrice = item.condition === 'Ugly' ? discountedPrice(item.price, item.discount) : item.price
    return { ...item, unitPrice, subtotal: Math.round(unitPrice * item.quantity * 100) / 100 }
  })
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0)

  // One group per farm (same grouping as checkout)
  const farms = []
  lines.forEach((line) => {
    const key = line.farmerId || line.farmName || 'farm'
    let farm = farms.find((f) => f.key === key)
    if (!farm) {
      farm = { key, name: line.farmName || 'Farm', lines: [], subtotal: 0 }
      farms.push(farm)
    }
    farm.lines.push(line)
    farm.subtotal = Math.round((farm.subtotal + line.subtotal) * 100) / 100
  })

  if (items.length === 0) {
    return (
      <div className="cart-page">
        <section className="page-band page-band--sage cart">
          <div className="page-wrap">
            <div className="page-head">
              <h1 className="cart__title">Your Cart</h1>
            </div>
            <div className="cart__empty">
              <span className="cart__empty-icon" aria-hidden="true">
                <svg width="34" height="34" viewBox="0 0 24 24">
                  <circle cx="9" cy="20" r="1.4" />
                  <circle cx="18" cy="20" r="1.4" />
                  <path d="M2.5 3h2.6l2.4 11.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7H6.1" />
                </svg>
              </span>
              <h2>Your cart is empty.</h2>
              <p>Fresh palay, mais, monggo and mani from local farmers are waiting for you.</p>
              <Link to="/products" className="btn page-btn page-btn--primary">Browse Products →</Link>
            </div>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="cart-page">
      <section className="page-band page-band--sage cart">
        <div className="page-wrap">
          <div className="cart__head">
            <div className="page-head">
              <h1 className="cart__title">Your Cart</h1>
              <p>
                {count} {count === 1 ? 'item' : 'items'} from {farms.length} {farms.length === 1 ? 'farm' : 'farms'}
              </p>
            </div>
            <Link to="/products" className="cart__continue">← Continue shopping</Link>
          </div>

          <div className="cart__layout">
            <div className="cart__farms">
              {farms.map((farm) => (
                <section key={farm.key} className="cart__farm" aria-label={`Items from ${farm.name}`}>
                  <header className="cart__farm-head">
                    <h2>{farm.name}</h2>
                    {farms.length > 1 && <span>Separate order</span>}
                  </header>
                  <ul className="cart__list">
                    {farm.lines.map((line) => {
                      const cropIcon = CROPS.find((crop) => crop.slug === line.crop)?.icon
                      const atMax = line.quantity >= line.stock
                      return (
                        <li key={line.id} className="cart__item">
                          <Link to={`/product?id=${line.id}`} className="cart__thumb" tabIndex={-1} aria-hidden="true">
                            {line.image ? <img src={line.image} alt="" /> : <span className="cart__noimg">{cropIcon && <img src={cropIcon} alt="" />}</span>}
                          </Link>
                          <div className="cart__info">
                            <h3>
                              <Link to={`/product?id=${line.id}`}>{line.name}</Link>
                            </h3>
                            <p className="cart__price">
                              {line.condition === 'Ugly' && line.discount > 0 && <s>{peso(line.price)}</s>}
                              {peso(line.unitPrice)} / {line.unit}
                              {line.condition === 'Ugly' && line.discount > 0 && <span className="cart__ugly">Ugly Produce -{line.discount}%</span>}
                            </p>
                            {atMax && <p className="cart__max">All {line.stock} {line.unit} available are in your cart</p>}
                          </div>
                          <div className="cart__qty" role="group" aria-label={`Quantity of ${line.name}`}>
                            <button type="button" aria-label={`Remove one ${line.name}`} onClick={() => setQuantity(line.id, line.quantity - 1)}>−</button>
                            <span aria-live="polite">{line.quantity} {line.unit}</span>
                            <button
                              type="button"
                              aria-label={`Add one ${line.name}`}
                              onClick={() => setQuantity(line.id, line.quantity + 1)}
                              disabled={atMax}
                            >
                              +
                            </button>
                          </div>
                          <p className="cart__subtotal">{peso(line.subtotal)}</p>
                          <button type="button" className="cart__remove" onClick={() => removeItem(line.id)} aria-label={`Remove ${line.name} from cart`}>
                            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
                            </svg>
                            <span>Remove</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  {farms.length > 1 && (
                    <p className="cart__farm-total">
                      Subtotal from {farm.name}: <strong>{peso(farm.subtotal)}</strong>
                    </p>
                  )}
                </section>
              ))}
            </div>

            <aside className="cart__summary" aria-label="Order summary">
              <h2>Order Summary</h2>
              <dl className="cart__rows">
                {farms.map((farm) => (
                  <div key={farm.key}>
                    <dt>{farm.name}</dt>
                    <dd>{peso(farm.subtotal)}</dd>
                  </div>
                ))}
              </dl>
              <p className="cart__total">
                <span>Total</span>
                <strong>{peso(total)}</strong>
              </p>
              <Link to="/checkout" className="btn page-btn page-btn--primary cart__checkout">Proceed to Checkout</Link>
              <ul className="cart__notes">
                <li>Choose Pick Up at the Farm or Door-to-Door Delivery, and Cash or GCash, on the Delivery and Payment page.</li>
                {farms.length > 1 && <li>Each farm receives its own order.</li>}
                <li>You will log in (or create a buyer account) before placing the order. Prices and stock are checked again at checkout.</li>
              </ul>
            </aside>
          </div>
        </div>
      </section>

      {/* Phones: the total and the checkout button stay at the bottom of the screen */}
      <div className="cart__bar">
        <p>
          <span>Total</span>
          <strong>{peso(total)}</strong>
        </p>
        <Link to="/checkout" className="btn page-btn page-btn--primary">Checkout</Link>
      </div>
    </div>
  )
}
