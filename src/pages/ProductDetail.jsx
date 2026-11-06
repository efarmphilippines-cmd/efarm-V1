import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { fetchProduct } from '../lib/products'
import { formatDate } from '../lib/orders'
import { peso } from '../lib/pricing'
import { useCart } from '../context/CartContext'
import '../components/ConsumerForms.css'
import { useAddedToast, AddedToast } from '../components/CartExtras'
import { ProductReviews, RatingLine } from '../components/Reviews'
import { useProductRating } from '../lib/reviews'
import './ProductDetail.css'

// Product details (a screen not in Figma, designed in the eFarm style — decision D9).
// Address: /product?id=12
export default function ProductDetail() {
  const [searchParams] = useSearchParams()
  const id = Number(searchParams.get('id'))
  const { items, addItem } = useCart()
  const navigate = useNavigate()

  const [product, setProduct] = useState(null)
  const [state, setState] = useState('loading')
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState('')
  const [toast, showToast] = useAddedToast()
  const rating = useProductRating(id)

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) {
      setState('missing')
      return
    }
    let cancelled = false
    setState('loading')
    setQuantity(1) // start at 1 for every product
    setAdded('')
    fetchProduct(id)
      .then((row) => {
        if (cancelled) return
        setProduct(row)
        setState(row ? 'ready' : 'missing')
      })
      .catch(() => !cancelled && setState('error'))
    return () => {
      cancelled = true
    }
  }, [id])

  if (state === 'loading') return <p className="page-message">Loading product…</p>
  if (state === 'error') return <p className="page-message">The product could not be loaded. Please refresh the page.</p>
  if (state === 'missing') {
    return (
      <div className="page-message">
        <p>This product is not available anymore.</p>
        <Link to="/products" className="btn btn--yellow">Browse Products</Link>
      </div>
    )
  }

  const inCart = items.find((item) => item.id === product.id)?.quantity || 0
  const canAdd = product.stock - inCart
  const isUgly = product.condition === 'Ugly' && product.discount > 0
  const qty = Math.min(Math.max(quantity, 1), Math.max(canAdd, 1))

  function addToCart(goToCart) {
    const really = addItem(product, qty)
    if (really > 0) {
      setAdded(`${really} ${product.unit} added to your cart.`)
      showToast()
    }
    setQuantity(1)
    if (goToCart) navigate('/cart')
  }

  const harvestDates =
    product.harvestStart && product.harvestEnd
      ? `${formatDate(product.harvestStart)} – ${formatDate(product.harvestEnd)}`
      : formatDate(product.harvestStart || product.harvestEnd)

  return (
    <div className="cf-page">
    <section className="cf-shell detail">
      <p className="detail__crumbs">
        <Link to="/products">Products</Link> › <Link to={`/products?category=${product.crop}`}>{product.cropName}</Link> › {product.name}
      </p>

      <div className="detail__grid">
        <div className="detail__photo">
          {product.image ? <img src={product.image} alt={product.name} /> : <span>No photo yet</span>}
          {isUgly && <span className="detail__tag">Ugly Produce −{product.discount}%</span>}
        </div>

        <div className="detail__info cf-card">
          <h1>{product.name}</h1>
          <p className="detail__farm">
            from <strong>{product.farmName}</strong>
            {product.farmer?.farm_location ? ` · ${product.farmer.farm_location}` : ''}
          </p>
          {rating?.review_count > 0 && (
            <a href="#reviews" className="detail__rating" onClick={(e) => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' }) }}>
              <RatingLine summary={rating} /> <span>See reviews</span>
            </a>
          )}

          <p className="detail__price">
            {isUgly && <s>{peso(product.price)}</s>}
            <strong>{peso(product.finalPrice)}</strong> per {product.unit}
          </p>
          {isUgly && <p className="detail__ugly">Imperfect shape, same quality: saved from going to waste.</p>}

          <p className={product.stock > 0 ? 'detail__stock' : 'detail__stock is-out'}>
            {product.stock > 0 ? `${product.stock} ${product.unit} available` : 'Out of stock'}
          </p>

          {product.description && <p className="detail__desc">{product.description}</p>}

          {(product.harvestSeason || harvestDates) && (
            <dl className="detail__harvest">
              {product.harvestSeason && (<><dt>Harvest season</dt><dd>{product.harvestSeason}</dd></>)}
              {harvestDates && (<><dt>Expected harvest</dt><dd>{harvestDates}</dd></>)}
            </dl>
          )}

          {canAdd > 0 ? (
            <div className="detail__buy">
              <label htmlFor="qty">Quantity ({product.unit})</label>
              <div className="detail__qty">
                <button type="button" aria-label="Less" onClick={() => setQuantity(Math.max(qty - 1, 1))} disabled={qty <= 1}>−</button>
                <input id="qty" inputMode="numeric" value={qty}
                  onChange={(e) => setQuantity(Number(e.target.value.replace(/\D/g, '')) || 1)} />
                <button type="button" aria-label="More" onClick={() => setQuantity(qty + 1)} disabled={qty >= canAdd}>+</button>
              </div>
              <div className="detail__actions has-toast">
                <AddedToast toast={toast} />
                <button type="button" className="cf-btn cf-btn--primary" onClick={() => addToCart(false)}>Add to Cart</button>
                <button type="button" className="cf-btn cf-btn--ghost" onClick={() => addToCart(true)}>Buy Now</button>
              </div>
            </div>
          ) : (
            // (the toast stays visible here when the last units were just added)
            <div className="has-toast">
              <AddedToast toast={toast} />
              <p className="detail__note">{product.stock > 0 ? 'All available stock is already in your cart.' : 'This product is sold out for now.'}</p>
            </div>
          )}
          {added && <p className="detail__added" role="status">{added} <Link to="/cart">View cart</Link></p>}
          {inCart > 0 && !added && <p className="detail__note">{inCart} {product.unit} already in your cart.</p>}
        </div>
      </div>
      <ProductReviews productId={product.id} focus={searchParams.get('focus') === 'reviews'} />
    </section>
    </div>
  )
}
