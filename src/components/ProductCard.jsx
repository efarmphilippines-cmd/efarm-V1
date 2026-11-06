import { Link } from 'react-router'
import { useCart } from '../context/CartContext'
import { discountedPrice, peso } from '../lib/pricing'
import { CROPS } from '../data/products'
import { useAddedToast, AddedToast } from './CartExtras'
import { RatingLine } from './Reviews'
import { useProductRating } from '../lib/reviews'
import './ProductCard.css'

// One product tile (Products page). The photo is the main focus; then name, farm, price and stock.
// Required by the documents: price per unit, stock, farm name and the Ugly Produce discount.
const LOW_STOCK = 5

export default function ProductCard({ product }) {
  const { items, addItem } = useCart()
  const [toast, showToast] = useAddedToast()
  const inCart = items.find((item) => item.id === product.id)?.quantity || 0
  const soldOut = product.stock <= 0
  const lowStock = !soldOut && product.stock <= LOW_STOCK
  const reachedStock = inCart >= product.stock
  const isUgly = product.condition === 'Ugly' && product.discount > 0
  const finalPrice = isUgly ? discountedPrice(product.price, product.discount) : product.price
  const rating = useProductRating(product.id)
  const cropIcon = CROPS.find((crop) => crop.slug === product.crop)?.icon

  return (
    <article className={soldOut ? 'product-card is-soldout' : 'product-card'}>
      <Link to={`/product?id=${product.id}`} className="product-card__image" aria-label={`View ${product.name}`}>
        {product.image ? (
          <img src={product.image} alt={product.name} loading="lazy" />
        ) : (
          // Honest placeholder: a small crop icon, never a stock photo pretending to be this product
          <span className="product-card__nophoto">
            {cropIcon && <img src={cropIcon} alt="" />}
            No photo yet
          </span>
        )}
        {isUgly && <span className="product-card__tag">-{product.discount}%</span>}
        {soldOut && <span className="product-card__tag product-card__tag--out">Sold out</span>}
        {inCart > 0 && <span className="product-card__incart">✓ {inCart} in cart</span>}
      </Link>
      <div className="product-card__body">
        <h3><Link to={`/product?id=${product.id}`}>{product.name}</Link></h3>
        {product.farmName && <p className="product-card__farm">from {product.farmName}</p>}
        <RatingLine summary={rating} className="product-card__rating" />
        <p className="product-card__price">
          {isUgly && <s>{peso(product.price)}</s>}
          <strong>{peso(finalPrice)}</strong> / {product.unit}
        </p>
        <p className={`product-card__stock${soldOut ? ' is-out' : lowStock ? ' is-low' : ''}`}>
          <span className="product-card__dot" aria-hidden="true" />
          {soldOut ? 'Out of stock' : lowStock ? `Only ${product.stock} ${product.unit} left` : `${product.stock} ${product.unit} available`}
        </p>
        <div className="has-toast product-card__action">
        <AddedToast toast={toast} />
        <button
          type="button"
          className="product-card__button"
          onClick={() => { if (addItem(product) > 0) showToast() }}
          disabled={soldOut || reachedStock}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="9" cy="20" r="1.4" />
            <circle cx="18" cy="20" r="1.4" />
            <path d="M2.5 3h2.6l2.4 11.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7H6.1" />
          </svg>
          {soldOut ? 'Sold Out' : reachedStock ? 'All in Cart' : 'Add to Cart'}
        </button>
        </div>
      </div>
    </article>
  )
}
