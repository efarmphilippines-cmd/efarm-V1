import { createContext, useContext, useEffect, useState } from 'react'

// Shopping cart shared by every page.
// The cart is saved in this browser only (localStorage) until the buyer checks out.
// Checkout saves the order in the database, which re-checks prices and stock.
const CartContext = createContext(null)
const STORAGE_KEY = 'efarm-cart'

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || []
    // Keep only real database products (old sample items had ids like "sample-1")
    return saved.filter((item) => Number.isInteger(item.id))
  } catch {
    return []
  }
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(loadCart)

  // Save the cart whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Storage can be blocked (private mode). The cart still works until the page reloads.
    }
  }, [items])

  // Adds some of a product (1 by default), never more than what is in stock
  function addItem(product, amount = 1) {
    setItems((current) => {
      const existing = current.find((item) => item.id === product.id)
      if (existing) {
        const quantity = Math.min(existing.quantity + amount, product.stock)
        return current.map((item) => (item.id === product.id ? { ...item, ...product, quantity } : item))
      }
      return [...current, { ...product, quantity: Math.min(amount, product.stock) }]
    })
  }

  // Replaces the cart contents with fresh data (used by Checkout after re-checking the database)
  function replaceItems(next) {
    setItems(next)
  }

  function clearCart() {
    setItems([])
  }

  function setQuantity(id, quantity) {
    setItems((current) =>
      current
        .map((item) => (item.id === id ? { ...item, quantity: Math.min(Math.max(quantity, 0), item.stock) } : item))
        .filter((item) => item.quantity > 0),
    )
  }

  function removeItem(id) {
    setItems((current) => current.filter((item) => item.id !== id))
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
