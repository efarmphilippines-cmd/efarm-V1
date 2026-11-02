import { fetchProductsByIds } from './products'

// Repurchase: puts the products of a COMPLETED order back into the existing cart.
// Nothing is ordered or paid here. Current availability, stock and prices from the database are used
// (never the old order prices), and every product that cannot be added is listed with the reason.
//   order     : the order with its order_items (product_id, quantity, unit_price, products{product_name, unit})
//   cartItems : what is in the cart now (so we never go past the stock)
// → { add: [{ product, quantity }], limited: [...], skipped: [...], priceChanges: [...] }
export async function planRepurchase(order, cartItems) {
  const ids = [...new Set(order.order_items.map((item) => item.product_id))]
  const fresh = await fetchProductsByIds(ids) // only active products of approved farmers come back
  const add = []
  const limited = []
  const skipped = []
  const priceChanges = []

  for (const item of order.order_items) {
    const name = item.products?.product_name || 'A product'
    const unit = item.products?.unit || ''
    const product = fresh.find((p) => p.id === item.product_id)
    if (!product) {
      skipped.push({ name, reason: 'no longer sold on eFarm' })
      continue
    }
    if (product.stock <= 0) {
      skipped.push({ name, reason: 'out of stock right now' })
      continue
    }
    const inCart = cartItems.find((c) => c.id === product.id)?.quantity ?? 0
    const room = product.stock - inCart
    if (room <= 0) {
      skipped.push({ name, reason: `all ${product.stock} ${product.unit} available are already in your cart` })
      continue
    }
    const quantity = Math.min(item.quantity, room)
    if (quantity < item.quantity) limited.push({ name, wanted: item.quantity, quantity, unit: product.unit || unit })
    if (Math.abs(product.finalPrice - Number(item.unit_price)) >= 0.005) {
      priceChanges.push({ name, before: Number(item.unit_price), now: product.finalPrice, unit: product.unit || unit })
    }
    add.push({ product, quantity })
  }
  return { add, limited, skipped, priceChanges }
}
