import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useFarmers } from '../lib/useFarmers'
import { fetchProductsByIds } from '../lib/products'
import { placeOrder, DOOR_TO_DOOR, fetchSiteText } from '../lib/orders'
import { useCancellationRules } from '../lib/cancellations'
import PolicyText from '../components/PolicyText'
import './CancellationPolicy.css'
import { peso } from '../lib/pricing'
import { checkName, checkPhone, checkEmail } from '../lib/validate'
import { addressFromProfile, addressToColumns, checkAddress, composeAddress, hasSavedAddress, legacyAddress, sameAddress } from '../lib/address'
import AddressFields, { FormField } from '../components/AddressFields'
import LocationCheck from '../components/LocationCheck'
import ConfirmDialog from '../components/ConfirmDialog'
import '../components/ConsumerForms.css'
import './DeliveryPayment.css'

// Delivery and Payment (route /checkout, buyers only).
// 1. Re-checks every cart item against the database (price, stock, still available).
// 2. Delivery method: Pick Up at the Farm, or Door-to-Door Delivery (stored as 'Farmer delivery').
// 3. Contact Information and Delivery Address are filled in from the profile and can be changed
//    for THIS order only; they are saved to the profile only if the buyer ticks the box.
// 4. place_order() in the database saves one order per farm, using DATABASE prices,
//    together with the contact, address, confirmed map pin and delivery instructions.
// eFarm only records payments. It does not connect to GCash or move any money.
// There is no delivery fee in eFarm: any delivery charge is agreed with the farmer.
const PICKUP = 'Pickup'
const MAX_NOTE = 500

export default function Checkout() {
  const { profile, user, refreshProfile } = useAuth()
  const { items, replaceItems, clearCart } = useCart()
  const navigate = useNavigate()
  const { farmers: directory } = useFarmers()

  const [lines, setLines] = useState([])
  const [policy, setPolicy] = useState(null)        // Cancellation Policy (SQL 14)
  const rules = useCancellationRules()              // SQL 19: new rules only after an admin published them
  const [policyOk, setPolicyOk] = useState(false)
  const [policyError, setPolicyError] = useState('')
  const [state, setState] = useState('loading')
  const [changes, setChanges] = useState([])

  const savedContact = { name: profile.full_name ?? '', number: profile.contact_number ?? '', email: profile.email || user?.email || '' }
  const savedAddress = addressFromProfile(profile)
  const [delivery, setDelivery] = useState(PICKUP)
  const [contact, setContact] = useState(savedContact)
  const [saveContact, setSaveContact] = useState(false)
  const [address, setAddress] = useState(savedAddress)
  const [saveAddress, setSaveAddress] = useState(false)
  const [pin, setPin] = useState(null)
  const [instructions, setInstructions] = useState('')
  const [pickupNote, setPickupNote] = useState('')
  const [payment, setPayment] = useState('COD')
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false) // the "Are you sure?" window
  const sendingRef = useRef(false) // blocks a second order while the first one is being saved

  const doorToDoor = delivery === DOOR_TO_DOOR
  const contactChanged = contact.name.trim() !== savedContact.name.trim() || contact.number.replace(/[\s-]/g, '') !== savedContact.number
  const addressChanged = !sameAddress(address, savedAddress)
  const oldLine = legacyAddress(profile)

  // Re-check the cart against the database
  // quiet = re-check without hiding the form (after a failed order, so nothing typed is lost)
  async function refresh(cartItems, quiet = false) {
    if (!quiet) setState('loading')
    try {
      const fresh = await fetchProductsByIds(cartItems.map((item) => item.id))
      const notes = []
      const next = []
      for (const item of cartItems) {
        const product = fresh.find((p) => p.id === item.id)
        if (!product || product.stock === 0) {
          notes.push(`${item.name} is no longer available and was removed.`)
          continue
        }
        let quantity = item.quantity
        if (quantity > product.stock) {
          notes.push(`Only ${product.stock} ${product.unit} of ${product.name} are left, so your quantity was lowered.`)
          quantity = product.stock
        }
        if (product.finalPrice !== (item.finalPrice ?? item.price)) {
          notes.push(`The price of ${product.name} is now ${peso(product.finalPrice)} per ${product.unit}.`)
        }
        next.push({ ...product, quantity })
      }
      setChanges(notes)
      setLines(next)
      replaceItems(next)
      setState('ready')
    } catch (error) {
      if (quiet) return
      setSubmitError(error.message)
      setState('error')
    }
  }

  useEffect(() => {
    refresh(items)
    // Only check once when the page opens; later checks happen after a failed order
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Group the cart by farm: each farm becomes its own order
  const farms = []
  for (const line of lines) {
    let farm = farms.find((f) => f.farmerId === line.farmerId)
    if (!farm) {
      const info = directory.find((f) => f.user_id === line.farmerId)
      farm = { farmerId: line.farmerId, farmName: line.farmName, location: info?.farm_location || '', lines: [], total: 0 }
      farms.push(farm)
    }
    const subtotal = Math.round(line.finalPrice * line.quantity * 100) / 100
    farm.lines.push({ ...line, subtotal })
    farm.total = Math.round((farm.total + subtotal) * 100) / 100
  }
  const subtotal = farms.reduce((sum, farm) => Math.round((sum + farm.total) * 100) / 100, 0)
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)

  function updateContact(field) {
    return (event) => {
      setContact({ ...contact, [field]: event.target.value })
      if (errors[`contact-${field}`]) setErrors({ ...errors, [`contact-${field}`]: '' })
    }
  }

  function changeAddress(next) {
    setAddress(next)
    const cleared = { ...errors }
    for (const key of Object.keys(next)) if (next[key] !== address[key]) delete cleared[key]
    setErrors(cleared)
  }

  function validate() {
    const found = {
      'contact-name': checkName(contact.name),
      'contact-number': checkPhone(contact.number),
      'contact-email': checkEmail(contact.email),
    }
    if (doorToDoor) Object.assign(found, checkAddress(address))
    if (doorToDoor && instructions.length > MAX_NOTE) found.instructions = `Keep the instructions under ${MAX_NOTE} characters.`
    if (!doorToDoor && pickupNote.length > MAX_NOTE) found.pickupNote = `Keep the note under ${MAX_NOTE} characters.`
    Object.keys(found).forEach((k) => !found[k] && delete found[k])
    return found
  }

  useEffect(() => {
    fetchSiteText().then(setPolicy).catch(() => setPolicy(false))
  }, [])

  // Place Order: check the form first, then ask "Are you sure?" (nothing is sent yet)
  function handleSubmit(event) {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    setSubmitError('')
    setPolicyError(policyOk ? '' : 'Please read the Cancellation Policy and tick the box.')
    if (Object.keys(found).length === 0 && !policyOk) {
      document.getElementById('co-policy')?.focus()
      return
    }
    if (Object.keys(found).length > 0) {
      const first = Object.keys(found)[0]
      const id = first.startsWith('contact-') ? `co-${first}` : first === 'instructions' ? 'co-instructions' : first === 'pickupNote' ? 'co-pickup-note' : `co-addr-${first}`
      document.getElementById(id)?.focus()
      setSubmitError('Please complete the highlighted fields before placing your order.')
      return
    }
    setConfirmOpen(true)
  }

  const cancelConfirm = useCallback(() => {
    if (sendingRef.current) return
    setConfirmOpen(false)
  }, [])

  // "Yes, Place Order": saves the order ONCE with the existing database function
  async function placeNow() {
    if (sendingRef.current) return
    sendingRef.current = true
    setBusy(true)
    setSubmitError('')
    let orderIds
    try {
      orderIds = await placeOrder({
        items: lines,
        paymentMethod: payment,
        deliveryOption: delivery,
        notes: doorToDoor ? '' : pickupNote.trim(),
        contact: { name: contact.name.trim(), number: contact.number.replace(/[\s-]/g, ''), email: contact.email.trim() },
        delivery: { address: composeAddress(address), pin, instructions: instructions.trim() },
        policyVersion: policy?.version,
      })
      if (!Array.isArray(orderIds) || orderIds.length === 0) throw new Error('The order was not saved. Please try again.')
    } catch (error) {
      sendingRef.current = false
      setBusy(false)
      setSubmitError(`Your order was not placed. ${error.message || 'Please try again.'}`)
      // The policy was changed by an admin meanwhile: show the new version and ask again
      if ((error.message || '').includes('Cancellation Policy')) {
        setPolicyOk(false)
        fetchSiteText().then(setPolicy).catch(() => {})
      }
      refresh(lines, true) // stock or prices may have changed; the form stays as it is
      return
    }

    // The order is saved. Only now, and only if the buyer asked, update the saved profile.
    const profileChanges = {}
    if (saveContact && contactChanged) Object.assign(profileChanges, { full_name: contact.name.trim(), contact_number: contact.number.replace(/[\s-]/g, '') })
    if (doorToDoor && saveAddress && addressChanged) Object.assign(profileChanges, addressToColumns(address))
    let profileNote = ''
    if (Object.keys(profileChanges).length > 0) {
      const { error } = await supabase.from('profiles').update(profileChanges).eq('user_id', profile.user_id)
      if (error) profileNote = 'Your order was placed, but your profile could not be updated. You can update it in My Account.'
      else await refreshProfile()
    }
    clearCart()
    navigate(`/orders/confirmation?ids=${orderIds.join(',')}`, { replace: true, state: profileNote ? { profileNote } : undefined })
  }

  if (state === 'loading') return <div className="cf-page"><p className="page-message">Checking your cart…</p></div>
  if (state === 'error') return <div className="cf-page"><p className="page-message">Your cart could not be checked right now. Please refresh the page. ({submitError})</p></div>

  if (lines.length === 0) {
    return (
      <div className="cf-page">
        <section className="cf-shell dp">
          <header className="cf-page__head"><h1>Delivery and Payment</h1></header>
          {changes.length > 0 && <ul className="cf-note">{changes.map((c) => <li key={c}>{c}</li>)}</ul>}
          <div className="cf-card dp-empty">
            <p>Your cart is empty.</p>
            <Link to="/products" className="cf-btn cf-btn--primary">Browse Products</Link>
          </div>
        </section>
      </div>
    )
  }

  let step = 0
  const nextStep = () => (step += 1)

  return (
    <div className="cf-page">
      <section className="cf-shell dp">
        <header className="cf-page__head dp__head">
          <Link to="/cart" className="dp__back">← Back to cart</Link>
          <h1>Delivery and Payment</h1>
          <p>Choose how you’ll get your order, check your details, and review the total before placing your order.</p>
        </header>

        {changes.length > 0 && (
          <div className="cf-note" role="status">
            <strong>We updated your cart:</strong>
            <ul>{changes.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        )}

        <form className="dp__grid" onSubmit={handleSubmit} noValidate>
          <div className="dp__main">
            {/* ---------- Delivery method ---------- */}
            <section className="cf-card" aria-labelledby="dp-method">
              <CardHead n={nextStep()} id="dp-method" title="Delivery Method" text="How would you like to get your order?" />
              <div className="dp-options" role="radiogroup" aria-labelledby="dp-method">
                <OptionCard name="delivery" value={PICKUP} checked={!doorToDoor} onChange={setDelivery} icon={<BarnIcon />}
                  title="Pick Up at the Farm" text="Collect your order directly from the farm. No delivery address needed." />
                <OptionCard name="delivery" value={DOOR_TO_DOOR} checked={doorToDoor} onChange={setDelivery} icon={<TruckIcon />}
                  title="Door-to-Door Delivery" text="The farmer brings your order to your address." />
              </div>

              {!doorToDoor && (
                <div className="dp-pickup dp-appear">
                  <h3>Pickup location{farms.length > 1 ? 's' : ''}</h3>
                  <ul>
                    {farms.map((farm) => (
                      <li key={farm.farmerId}>
                        <span className="dp-pickup__icon" aria-hidden="true"><PinIcon /></span>
                        <div>
                          <strong>{farm.farmName || 'Farm'}</strong>
                          {farm.location
                            ? <span>{farm.location}</span>
                            : <span className="dp-muted">This farmer hasn’t added a farm location yet. They will contact you with pickup details.</span>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="cf-hint">The farmer will tell you when your order is ready for pickup.</p>
                  <div className="cf-field dp-pickup__note">
                    <label htmlFor="co-pickup-note">Note to the farmer <span className="cf-opt">(optional)</span></label>
                    <textarea id="co-pickup-note" className="cf-textarea" rows="2" maxLength={MAX_NOTE} value={pickupNote}
                      onChange={(e) => setPickupNote(e.target.value)} placeholder="e.g. I can pick up on Saturday morning." />
                    {errors.pickupNote && <p className="cf-error">{errors.pickupNote}</p>}
                  </div>
                </div>
              )}
            </section>

            {/* ---------- Contact information ---------- */}
            <section className="cf-card" aria-labelledby="dp-contact">
              <CardHead n={nextStep()} id="dp-contact" title="Contact Information"
                text="Filled in from your profile. Changes here apply to this order only." />
              <div className="cf-grid">
                <FormField id="co-contact-name" label="Full Name" value={contact.name} onChange={updateContact('name')}
                  autoComplete="name" error={errors['contact-name']} />
                <FormField id="co-contact-number" label="Contact Number" value={contact.number} onChange={updateContact('number')}
                  type="tel" inputMode="tel" autoComplete="tel" placeholder="09171234567" error={errors['contact-number']} />
                <div className="cf-field--wide">
                  <FormField id="co-contact-email" label="Email Address" value={contact.email} onChange={updateContact('email')}
                    type="email" autoComplete="email" error={errors['contact-email']}
                    hint={contact.email.trim() !== savedContact.email ? 'This email is used for this order only. Your account email stays the same.' : undefined} />
                </div>
              </div>
              {contactChanged && (
                <label className="cf-check">
                  <input type="checkbox" checked={saveContact} onChange={(e) => setSaveContact(e.target.checked)} />
                  <span>Save this name and contact number to my profile</span>
                </label>
              )}
            </section>

            {doorToDoor && (
              <>
                {/* ---------- Delivery address ---------- */}
                <section className="cf-card dp-appear" aria-labelledby="dp-address">
                  <CardHead n={nextStep()} id="dp-address" title="Delivery Address" text="Where should the farmer deliver? Fields marked * are required." />
                  <div className="dp-address__status">
                    {hasSavedAddress(profile) ? (
                      addressChanged ? (
                        <>
                          <span className="dp-badge dp-badge--edit">Edited for this order</span>
                          <button type="button" className="cf-link" onClick={() => { setAddress(savedAddress); setSaveAddress(false) }}>
                            Use my saved address
                          </button>
                        </>
                      ) : (
                        <span className="dp-badge">Using your saved address</span>
                      )
                    ) : (
                      <span className="dp-badge dp-badge--edit">No saved address yet</span>
                    )}
                  </div>
                  {oldLine && <p className="cf-note">Previously saved address: <strong>{oldLine}</strong>. Please enter it in the boxes below.</p>}
                  <AddressFields idPrefix="co-addr" value={address} onChange={changeAddress} errors={errors} />
                  {addressChanged && (
                    <label className="cf-check">
                      <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />
                      <span>{hasSavedAddress(profile) ? 'Also update my saved address with this one' : 'Save this address to my profile for next time'}</span>
                    </label>
                  )}
                  <LocationCheck parts={address} pin={pin} onPin={setPin}
                    savedPin={!addressChanged && profile.address_lat != null ? { lat: profile.address_lat, lng: profile.address_lng } : null} />
                </section>

                {/* ---------- Delivery instructions ---------- */}
                <section className="cf-card dp-appear" aria-labelledby="dp-instructions">
                  <CardHead n={nextStep()} id="dp-instructions" title="Delivery Instructions (Optional)" text="Anything the farmer should know when delivering." />
                  <label htmlFor="co-instructions" className="sr-only">Delivery instructions</label>
                  <textarea id="co-instructions" className="cf-textarea" rows="2" maxLength={MAX_NOTE} value={instructions}
                    onChange={(e) => setInstructions(e.target.value)} aria-invalid={Boolean(errors.instructions)}
                    placeholder="Example: Please leave the order with the guard, call before arriving, or use the side entrance." />
                  <span className="cf-count">{instructions.length} / {MAX_NOTE}</span>
                  {errors.instructions && <p className="cf-error">{errors.instructions}</p>}
                </section>
              </>
            )}

            {/* ---------- Payment method ---------- */}
            <section className="cf-card" aria-labelledby="dp-payment">
              <CardHead n={nextStep()} id="dp-payment" title="Payment Method" text="eFarm records your payment choice only. It does not process GCash payments or hold any money." />
              <div className="dp-options" role="radiogroup" aria-labelledby="dp-payment">
                <OptionCard name="payment" value="COD" checked={payment === 'COD'} onChange={setPayment} icon={<CashIcon />}
                  title={doorToDoor ? 'Cash on Delivery' : 'Cash on Pickup'} text="Pay the farmer in cash when you receive your order." />
                <OptionCard name="payment" value="GCash" checked={payment === 'GCash'} onChange={setPayment} icon={<PhoneIcon />}
                  title="GCash" text="You’ll see the farmer’s GCash number after ordering. Pay in your GCash app, then enter the reference number." />
              </div>
            </section>
          </div>

          {/* ---------- Summaries ---------- */}
          <aside className="dp__side">
            <section className="cf-card dp-summary" aria-labelledby="dp-order-summary">
              <h2 id="dp-order-summary">Order Summary</h2>
              <p className="dp-muted">{itemCount} {itemCount === 1 ? 'item' : 'items'} from {farms.length} {farms.length === 1 ? 'farm' : 'farms'}</p>
              {farms.length > 1 && <p className="cf-hint">Each farm receives its own order.</p>}
              {farms.map((farm) => (
                <div key={farm.farmerId} className="dp-farm">
                  <h3>{farm.farmName || 'Farm'}</h3>
                  <ul className="dp-items">
                    {farm.lines.map((line) => (
                      <li key={line.id}>
                        {line.image ? <img src={line.image} alt="" /> : <span className="dp-items__noimg" aria-hidden="true" />}
                        <div className="dp-items__text">
                          <strong>{line.name}</strong>
                          <span>{line.quantity} {line.unit} × {peso(line.finalPrice)}</span>
                        </div>
                        <span className="dp-items__sub">{peso(line.subtotal)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>

            <section className="cf-card dp-summary dp-pay" aria-labelledby="dp-payment-summary">
              <h2 id="dp-payment-summary">Payment Summary</h2>
              <dl className="dp-rows">
                <div><dt>Order Subtotal</dt><dd>{peso(subtotal)}</dd></div>
                <div>
                  <dt>Delivery Fee</dt>
                  <dd className="dp-rows__soft">{doorToDoor ? 'Arranged with farmer' : 'None (pick up)'}</dd>
                </div>
                {doorToDoor && <p className="dp-rows__note">eFarm does not add a delivery fee. Any delivery charge is agreed directly with the farmer and is not included in this total.</p>}
                <div><dt>Payment Method</dt><dd>{payment === 'COD' ? (doorToDoor ? 'Cash on Delivery' : 'Cash on Pickup') : 'GCash'}</dd></div>
                <div><dt>Delivery</dt><dd>{doorToDoor ? 'Door-to-Door Delivery' : 'Pick Up at the Farm'}</dd></div>
                {doorToDoor && <div><dt>Map pin</dt><dd className="dp-rows__soft">{pin ? 'Confirmed' : 'Not confirmed'}</dd></div>}
                <div className="dp-rows__total"><dt>Total Amount to Pay</dt><dd>{peso(subtotal)}</dd></div>
              </dl>
              <div className={policyError ? 'dp-policy is-error' : 'dp-policy'}>
                <p className="dp-policy__title">Cancellation Policy</p>
                <ul>
                  <li>You can cancel by yourself only while the order is <strong>Pending</strong>.</li>
                  {rules.active ? (
                    <>
                      <li>After the farmer confirms, use <strong>Request cancellation</strong>; the farmer approves or declines.</li>
                      <li>GCash: send your payment details within <strong>3 days</strong>, or the order is cancelled automatically.</li>
                      <li>Refunds for cancelled paid orders come from the farmer and are recorded on the order.</li>
                    </>
                  ) : (
                    <>
                      <li>After the farmer confirms, contact the farm to cancel.</li>
                      <li>GCash refunds for cancelled paid orders are arranged with the farmer.</li>
                    </>
                  )}
                </ul>
                {policy ? (
                  <details>
                    <summary>Read the full policy</summary>
                    <PolicyText body={policy.body} />
                  </details>
                ) : policy === false ? <p className="cf-error">The policy could not be loaded. <Link to="/policy/cancellation">Open it here</Link>.</p> : null}
                <label className="dp-policy__check">
                  <input id="co-policy" type="checkbox" checked={policyOk} disabled={!policy}
                    onChange={(e) => { setPolicyOk(e.target.checked); if (e.target.checked) setPolicyError('') }} aria-invalid={Boolean(policyError)} />
                  <span>I have read the <Link to="/policy/cancellation" target="_blank">Cancellation Policy</Link>.</span>
                </label>
                {policyError && <p className="cf-error">{policyError}</p>}
              </div>
              {submitError && !confirmOpen && <p className="cf-note cf-note--error" role="alert">{submitError}</p>}
              <button type="submit" className="cf-btn cf-btn--primary dp-place" disabled={busy}>
                {`Place Order${farms.length > 1 ? 's' : ''} · ${peso(subtotal)}`}
              </button>
              <p className="cf-hint dp-fine">Final prices are confirmed by the database when you place the order. Your payment is marked as paid only after the farmer checks it.</p>
            </section>
          </aside>
        </form>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        busy={busy}
        title="Are you sure?"
        text="Please review your order details before confirming. Once you proceed, your order will be submitted."
        confirmLabel={farms.length > 1 ? 'Yes, Place Orders' : 'Yes, Place Order'}
        busyLabel="Placing your order…"
        error={submitError}
        onConfirm={placeNow}
        onCancel={cancelConfirm}
      >
        <dl className="confirm-dialog__summary">
          <div><dt>Delivery</dt><dd>{doorToDoor ? 'Door-to-Door Delivery' : 'Pick Up at the Farm'}</dd></div>
          {doorToDoor && <div><dt>Deliver to</dt><dd>{composeAddress(address)}</dd></div>}
          <div><dt>Payment</dt><dd>{payment === 'COD' ? (doorToDoor ? 'Cash on Delivery' : 'Cash on Pickup') : 'GCash'}</dd></div>
          <div><dt>Items</dt><dd>{itemCount} from {farms.length} {farms.length === 1 ? 'farm' : 'farms'}{farms.length > 1 ? ` (${farms.length} orders)` : ''}</dd></div>
          <div className="confirm-dialog__total"><dt>Total to pay</dt><dd>{peso(subtotal)}</dd></div>
        </dl>
      </ConfirmDialog>
    </div>
  )
}

function CardHead({ n, id, title, text }) {
  return (
    <div className="cf-card__head">
      <span className="cf-card__num" aria-hidden="true">{n}</span>
      <div>
        <h2 id={id}>{title}</h2>
        {text && <p>{text}</p>}
      </div>
    </div>
  )
}

// A big clickable choice card (a real radio button inside, for keyboards and screen readers)
function OptionCard({ name, value, checked, onChange, icon, title, text }) {
  return (
    <label className={checked ? 'dp-option is-selected' : 'dp-option'}>
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="dp-option__input" />
      <span className="dp-option__check" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="13" height="13"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      </span>
      <span className="dp-option__icon">{icon}</span>
      <span className="dp-option__text">
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
    </label>
  )
}

// Icons from the free Lucide set (ISC licence)
function Svg({ children }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}
function BarnIcon() {
  return <Svg><path d="M3 21V9l9-6 9 6v12" /><path d="M9 21v-7h6v7" /><path d="M3 21h18" /></Svg>
}
function TruckIcon() {
  return <Svg><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" /><path d="M15 18H9" /><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14" /><circle cx="17" cy="18" r="2" /><circle cx="7" cy="18" r="2" /></Svg>
}
function CashIcon() {
  return <Svg><rect width="20" height="12" x="2" y="6" rx="2" /><circle cx="12" cy="12" r="2" /><path d="M6 12h.01M18 12h.01" /></Svg>
}
function PhoneIcon() {
  return <Svg><rect width="14" height="20" x="5" y="2" rx="2" /><path d="M12 18h.01" /></Svg>
}
function PinIcon() {
  return <Svg><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" /><circle cx="12" cy="10" r="3" /></Svg>
}
