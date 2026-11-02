import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { useCart } from '../context/CartContext'
import { discountedPrice, peso } from '../lib/pricing'
import { CROPS } from '../data/products'
import './CartDrawer.css'

// Quick cart that slides in from the right when the navbar cart icon is clicked.
// It uses the SAME cart as the Cart page (CartContext): no second cart, same prices and limits.
// It has no footer on purpose; "View Full Cart" opens the full Cart page (which has the footer).
export default function CartDrawer({ open, onClose }) {
  const { items, count, setQuantity, removeItem } = useCart()
  const closeRef = useRef(null)
  const lastFocus = useRef(null)

  const lines = items.map((item) => {
    const unitPrice = item.condition === 'Ugly' ? discountedPrice(item.price, item.discount) : item.price
    return { ...item, unitPrice, subtotal: Math.round(unitPrice * item.quantity * 100) / 100 }
  })
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0)

  // While open: Escape closes, the page behind does not scroll, focus moves into the drawer
  useEffect(() => {
    if (!open) return
    lastFocus.current = document.activeElement
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const timer = setTimeout(() => closeRef.current?.focus(), 60)
    function onKey(event) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      document.body.style.overflow = before
      document.removeEventListener('keydown', onKey)
      lastFocus.current?.focus?.() // back to the cart icon
    }
  }, [open, onClose])

  return createPortal(
    <div className={open ? 'cart-drawer is-open' : 'cart-drawer'} aria-hidden={!open}>
      <div className="cart-drawer__backdrop" onClick={onClose} />
      <aside
        className="cart-drawer__panel ag-pattern"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        inert={!open}
      >
        <header className="cart-drawer__head">
          <h2 id="cart-drawer-title">
            Your Cart {count > 0 && <span>({count} {count === 1 ? 'item' : 'items'})</span>}
          </h2>
          <button type="button" ref={closeRef} className="cart-drawer__close" onClick={onClose} aria-label="Close cart">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        {lines.length === 0 ? (
          <div className="cart-drawer__empty">
            <span className="cart-drawer__empty-icon" aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24">
                <circle cx="9" cy="20" r="1.4" />
                <circle cx="18" cy="20" r="1.4" />
                <path d="M2.5 3h2.6l2.4 11.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7H6.1" />
              </svg>
            </span>
            <p className="cart-drawer__empty-title">Your cart is empty.</p>
            <p>Fresh palay, mais, monggo and mani from local farmers are waiting for you.</p>
            <Link to="/products" className="btn page-btn page-btn--primary" onClick={onClose}>Browse Products →</Link>
          </div>
        ) : (
          <>
            <ul className="cart-drawer__list">
              {lines.map((line) => {
                const cropIcon = CROPS.find((crop) => crop.slug === line.crop)?.icon
                return (
                  <li key={line.id} className="cart-drawer__item">
                    <span className="cart-drawer__thumb">
                      {line.image ? <img src={line.image} alt="" /> : cropIcon && <img src={cropIcon} alt="" className="cart-drawer__icon" />}
                    </span>
                    <div className="cart-drawer__info">
                      <Link to={`/product?id=${line.id}`} className="cart-drawer__name" onClick={onClose}>{line.name}</Link>
                      <p className="cart-drawer__meta">
                        {peso(line.unitPrice)} / {line.unit}{line.farmName ? ` · ${line.farmName}` : ''}
                      </p>
                      <div className="cart-drawer__row">
                        <div className="cart-drawer__qty" role="group" aria-label={`Quantity of ${line.name}`}>
                          <button type="button" aria-label={`Remove one ${line.name}`} onClick={() => setQuantity(line.id, line.quantity - 1)}>−</button>
                          <span aria-live="polite">{line.quantity} {line.unit}</span>
                          <button type="button" aria-label={`Add one ${line.name}`} onClick={() => setQuantity(line.id, line.quantity + 1)} disabled={line.quantity >= line.stock}>+</button>
                        </div>
                        <strong className="cart-drawer__subtotal">{peso(line.subtotal)}</strong>
                      </div>
                    </div>
                    <button type="button" className="cart-drawer__remove" onClick={() => removeItem(line.id)} aria-label={`Remove ${line.name} from cart`}>
                      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
                    </button>
                  </li>
                )
              })}
            </ul>

            <div className="cart-drawer__foot">
              <p className="cart-drawer__total">
                <span>Total</span>
                <strong>{peso(total)}</strong>
              </p>
              <p className="cart-drawer__note">Pickup or delivery and payment are chosen at checkout.</p>
              <Link to="/checkout" className="btn page-btn page-btn--primary cart-drawer__checkout" onClick={onClose}>Proceed to Checkout</Link>
              <Link to="/cart" className="btn page-btn page-btn--secondary cart-drawer__full" onClick={onClose}>View Full Cart</Link>
            </div>
          </>
        )}
      </aside>
    </div>,
    document.body,
  )
}
