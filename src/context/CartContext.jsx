import { createContext, useContext, useEffect, useState } from 'react'

// Shopping cart shared by every page.
// For now the cart is saved in this browser only (localStorage).
// In Phase 7 placing an order will save it to the database.
const CartContext = createContext(null)
const STORAGE_KEY = 'efarm-cart'

function loadCart() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []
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

  // Adds one more of a product, never more than what is in stock
  function addItem(product) {
    setItems((current) => {
      const existing = current.find((item) => item.id === product.id)
      if (existing) {
        if (existing.quantity >= product.stock) return current
        return current.map((item) => (item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item))
      }
      return [...current, { ...product, quantity: 1 }]
    })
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
    <CartContext.Provider value={{ items, count, addItem, setQuantity, removeItem }}>
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  return useContext(CartContext)
}
