import { Link } from 'react-router'
import { useCart } from '../context/CartContext'
import { discountedPrice, peso } from '../lib/pricing'
import './ProductCard.css'

// One product tile. Figma: Products > "Check Our Products" cards (image + name + Add to Cart).
// Added on purpose (required by the documents): price per unit, stock, farm name and the Ugly Produce discount.
export default function ProductCard({ product, buttonStyle = 'green' }) {
  const { items, addItem } = useCart()
  const inCart = items.find((item) => item.id === product.id)?.quantity || 0
  const soldOut = product.stock <= 0
  const reachedStock = inCart >= product.stock
  const isUgly = product.condition === 'Ugly' && product.discount > 0
  const finalPrice = isUgly ? discountedPrice(product.price, product.discount) : product.price

  return (
    <article className="product-card">
      <Link to={`/product?id=${product.id}`} className="product-card__image" aria-label={`View ${product.name}`}>
        {product.image ? (
          <img src={product.image} alt={product.name} />
        ) : (
          <span className="product-card__nophoto">No photo yet</span>
        )}
        {isUgly && <span className="product-card__tag">-{product.discount}%</span>}
      </Link>
      <div className="product-card__body">
        <h3><Link to={`/product?id=${product.id}`}>{product.name}</Link></h3>
        {product.farmName && <p className="product-card__farm">from {product.farmName}</p>}
        <p className="product-card__price">
          {isUgly && <s>{peso(product.price)}</s>}
          <strong>{peso(finalPrice)}</strong> / {product.unit}
        </p>
        <p className={soldOut ? 'product-card__stock is-out' : 'product-card__stock'}>
          {soldOut ? 'Out of stock' : `${product.stock} ${product.unit} available`}
        </p>
        <button
          type="button"
          className={`product-card__button product-card__button--${buttonStyle}`}
          onClick={() => addItem(product)}
          disabled={soldOut || reachedStock}
        >
          <img src="/images/icon-cart.png" alt="" width="16" height="20" />
          {soldOut ? 'Sold Out' : reachedStock ? 'All in Cart' : 'Add to Cart'}
        </button>
        {inCart > 0 && <p className="product-card__incart">{inCart} in cart</p>}
      </div>
    </article>
  )
}
