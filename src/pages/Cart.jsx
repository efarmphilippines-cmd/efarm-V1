import { Link } from 'react-router'
import { useCart } from '../context/CartContext'
import { discountedPrice, peso } from '../lib/pricing'
import './Cart.css'

// Cart page. There is no Cart frame in Figma (decision D9: designed in the same style).
// "Proceed to Checkout" opens /checkout, which re-checks prices and stock in the database.
export default function Cart() {
  const { items, setQuantity, removeItem } = useCart()

  const lines = items.map((item) => {
    const unitPrice = item.condition === 'Ugly' ? discountedPrice(item.price, item.discount) : item.price
    return { ...item, unitPrice, subtotal: Math.round(unitPrice * item.quantity * 100) / 100 }
  })
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0)

  if (items.length === 0) {
    return (
      <section className="cart container">
        <h1 className="section-title">Your Cart</h1>
        <div className="cart__empty">
          <p>Your cart is empty.</p>
          <Link to="/products" className="btn btn--yellow">Browse Products →</Link>
        </div>
      </section>
    )
  }

  return (
    <section className="cart container">
      <h1 className="section-title">Your Cart</h1>
      <ul className="cart__list">
        {lines.map((line) => (
          <li key={line.id} className="cart__item">
            {line.image ? <img src={line.image} alt="" /> : <span className="cart__noimg" />}
            <div className="cart__info">
              <h2><Link to={`/product?id=${line.id}`}>{line.name}</Link>{line.condition === 'Ugly' && <span className="cart__ugly">Ugly Produce -{line.discount}%</span>}</h2>
              <p>{peso(line.unitPrice)} / {line.unit}{line.farmName ? ` · ${line.farmName}` : ''}</p>
            </div>
            <div className="cart__qty">
              <button type="button" aria-label={`Remove one ${line.name}`} onClick={() => setQuantity(line.id, line.quantity - 1)}>−</button>
              <span aria-live="polite">{line.quantity} {line.unit}</span>
              <button
                type="button"
                aria-label={`Add one ${line.name}`}
                onClick={() => setQuantity(line.id, line.quantity + 1)}
                disabled={line.quantity >= line.stock}
              >
                +
              </button>
            </div>
            <p className="cart__subtotal">{peso(line.subtotal)}</p>
            <button type="button" className="cart__remove" onClick={() => removeItem(line.id)}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="cart__summary">
        <p>Total: <strong>{peso(total)}</strong></p>
        <Link to="/checkout" className="btn btn--green">Proceed to Checkout</Link>
        <p className="dash-help">You will log in (or create a buyer account) before placing the order. Prices and stock are checked again at checkout.</p>
      </div>
    </section>
  )
}
