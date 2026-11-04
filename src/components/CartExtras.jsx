import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useCart } from '../context/CartContext'
import './CartExtras.css'

// 1. "Item added to cart!" — a small message right above the Add to Cart button.
//    Call show() only after addItem() reported that something was really added.
export function useAddedToast(duration = 2400) {
  const [toast, setToast] = useState(null) // { id, text }
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  function show(text = 'Item added to cart!') {
    clearTimeout(timer.current)
    setToast({ id: Date.now(), text })
    timer.current = setTimeout(() => setToast(null), duration)
  }
  return [toast, show]
}

export function AddedToast({ toast }) {
  if (!toast) return null
  return (
    <span key={toast.id} className="added-toast" role="status" aria-live="polite">
      <span className="added-toast__icon" aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" /></svg>
      </span>
      {toast.text}
    </span>
  )
}

// 2. "Your Shopping Bag" — a small box on the shopping pages showing the REAL cart count
//    (the same cart as the header icon). Hidden when the cart is empty and on the cart/checkout pages.
const SHOP_PAGES = ['/', '/products', '/product', '/farmers', '/farmers/view']

export function ShoppingBag() {
  const { count, items } = useCart()
  const { pathname } = useLocation()
  const [bump, setBump] = useState(false)
  const last = useRef(count)

  useEffect(() => {
    if (count > last.current) {
      setBump(true)
      const t = setTimeout(() => setBump(false), 450)
      last.current = count
      return () => clearTimeout(t)
    }
    last.current = count
    return undefined
  }, [count])

  if (count === 0 || !SHOP_PAGES.includes(pathname)) return null
  const products = items.length
  return (
    <aside className={bump ? 'bag is-bump' : 'bag'} aria-label="Your Shopping Bag">
      <span className="bag__icon" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24"><path d="M6 7h12l1 13H5L6 7Z" /><path d="M9 7V6a3 3 0 0 1 6 0v1" /></svg>
        <span className="bag__count">{count > 99 ? '99+' : count}</span>
      </span>
      <span className="bag__text">
        <strong>Your Shopping Bag</strong>
        <span data-testid="bag-count">{count} {count === 1 ? 'item' : 'items'} in your cart{products > 1 ? ` · ${products} products` : ''}</span>
      </span>
      <Link to="/cart" className="bag__link">View Cart</Link>
    </aside>
  )
}
