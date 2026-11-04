import { createContext, useContext, useEffect, useState } from 'react'
import { useAuth } from './AuthContext'

// Shopping cart shared by every page.
// Each account has its OWN cart in this browser, so on a shared computer the next
// person never sees someone else's items:
//   - logged out: a "guest" cart (empty again after someone logs out)
//   - logged in:  that account's cart (kept for the next time they log in here)
// Items added while logged out move into the account's cart when the person logs in,
// so "add to cart -> log in -> checkout" still works.
// Checkout saves the order in the database, which re-checks prices and stock.
const CartContext = createContext(null)
const GUEST_KEY = 'efarm-cart:guest'
const OLD_SHARED_KEY = 'efarm-cart' // the old cart that every user of the browser shared
const keyForUser = (userId) => `efarm-cart:${userId}`

function readCart(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key)) || []
    // Keep only real database products (old sample items had ids like "sample-1")
    return Array.isArray(saved) ? saved.filter((item) => Number.isInteger(item.id) && item.quantity > 0) : []
  } catch {
    return []
  }
}

function writeCart(key, items) {
  try {
    if (items.length === 0) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(items))
  } catch {
    // Storage can be blocked (private mode). The cart still works until the page reloads.
  }
}

function forget(key) {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

// Adds the guest items into the account's cart (never more than the stock)
function mergeCarts(accountItems, guestItems) {
  const merged = [...accountItems]
  for (const guest of guestItems) {
    const index = merged.findIndex((item) => item.id === guest.id)
    if (index === -1) merged.push(guest)
    else merged[index] = { ...merged[index], ...guest, quantity: Math.min(merged[index].quantity + guest.quantity, guest.stock) }
  }
  return merged
}

export function CartProvider({ children }) {
  const { user, loading } = useAuth()
  // key = whose cart is showing (null while we still check who is logged in)
  const [cart, setCart] = useState({ key: null, items: [] })
  const ownerKey = loading ? null : user ? keyForUser(user.id) : GUEST_KEY

  // Switch carts when someone logs in or out
  useEffect(() => {
    if (!ownerKey) return
    forget(OLD_SHARED_KEY)
    let items = readCart(ownerKey)
    if (ownerKey !== GUEST_KEY) {
      const guestItems = readCart(GUEST_KEY)
      if (guestItems.length > 0) {
        items = mergeCarts(items, guestItems)
        forget(GUEST_KEY)
        writeCart(ownerKey, items)
      }
    }
    setCart({ key: ownerKey, items })
  }, [ownerKey])

  // Save the cart whenever it changes (into the current owner's slot only)
  useEffect(() => {
    if (cart.key) writeCart(cart.key, cart.items)
  }, [cart])

  const items = cart.key === ownerKey ? cart.items : []

  function update(change) {
    setCart((current) => (current.key ? { ...current, items: change(current.items) } : current))
  }

  // Adds some of a product (1 by default), never more than what is in stock.
  // Returns how many units were really added (0 = nothing, e.g. all stock already in the cart),
  // so the "Item added to cart!" message only appears after a real change.
  function addItem(product, amount = 1) {
    if (!cart.key) return 0
    const already = items.find((item) => item.id === product.id)?.quantity ?? 0
    const added = Math.max(0, Math.min(already + amount, product.stock) - already)
    if (added === 0) return 0
    update((current) => {
      const existing = current.find((item) => item.id === product.id)
      if (existing) {
        const quantity = Math.min(existing.quantity + amount, product.stock)
        return current.map((item) => (item.id === product.id ? { ...item, ...product, quantity } : item))
      }
      return [...current, { ...product, quantity: Math.min(amount, product.stock) }]
    })
    return added
  }

  // Replaces the cart contents with fresh data (used by Checkout after re-checking the database)
  function replaceItems(next) {
    update(() => next)
  }

  function clearCart() {
    update(() => [])
  }

  function setQuantity(id, quantity) {
    update((current) =>
      current
        .map((item) => (item.id === id ? { ...item, quantity: Math.min(Math.max(quantity, 0), item.stock) } : item))
        .filter((item) => item.quantity > 0),
    )
  }

  function removeItem(id) {
    update((current) => current.filter((item) => item.id !== id))
  }

  const count = items.reduce((sum, item) => sum + item.quantity, 0)

  return (
    <CartContext.Provider value={{ items, count, addItem, setQuantity, removeItem, replaceItems, clearCart }}>
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  return useContext(CartContext)
}
