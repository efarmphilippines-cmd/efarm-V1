import { Fragment, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, Pill, Pager, usePages, MoreMenu } from '../components/admin/AdminUi'
import { CartIcon, DownloadIcon, PrintIcon, SearchIcon } from '../components/admin/AdminIcons'
import { updateOrderStatus, setPaymentStatus, orderNumber, formatDateTime, ORDER_FILTERS, tabLabel } from '../lib/orders'
import { inRange, farmLabel, toCsv, downloadText, todayManila, shortDate } from '../lib/adminReports'
import { peso } from '../lib/pricing'
import { itemsText } from './AdminDashboard'
import { signedUrl, RECEIPT_BUCKET } from '../lib/payments'
import { PaymentHistory } from '../components/PaymentReview'
import '../components/PaymentBox.css'
import ConfirmDialog from '../components/ConfirmDialog'
import { useCancellationRules, cancelWithRefund, checkRefundRecord } from '../lib/cancellations'

// Orders (admins only; Figma: efarm_orders_dashboard_new 1): records management for every order.
// Filters, details, CSV export and printing. Admins can also step in on an order
// (for example, a farmer who cannot log in); the database checks every change.
export default function AdminOrders() {
  const { data, reload } = useAdminData()
  const [params] = useSearchParams()
  const [status, setStatus] = useState(ORDER_FILTERS.includes(params.get('status')) ? params.get('status') : 'All')
  const [payment, setPayment] = useState('all')
  const [farm, setFarm] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [openId, setOpenId] = useState(Number(params.get('open')) || null)
  const [busyId, setBusyId] = useState(null)
  const rules = useCancellationRules()
  const [refunding, setRefunding] = useState(null) // paid order to cancel with a refund record (SQL 19)
  const [notice, setNotice] = useState(null)

  const { orders, people } = data
  const farms = [...new Set(orders.map((o) => o.farmer_id))]
    .map((id) => ({ id, name: farmLabel(people[id]) }))
    .sort((a, b) => a.name.localeCompare(b.name))

  const words = search.trim().toLowerCase()
  const datesWrong = Boolean(from && to && from > to)
  const matching = orders.filter((o) =>
    (farm === 'all' || o.farmer_id === farm) &&
    (payment === 'all' || o.payment_status === payment) &&
    (datesWrong || inRange(o.order_date, from, to)) &&
    (!words ||
      orderNumber(o.order_id).toLowerCase().includes(words) ||
      (people[o.buyer_id]?.full_name ?? '').toLowerCase().includes(words) ||
      farmLabel(people[o.farmer_id]).toLowerCase().includes(words) ||
      (o.gcash_reference ?? '').toLowerCase().includes(words) ||
      o.order_items.some((i) => (i.products?.product_name ?? '').toLowerCase().includes(words))),
  )
  const filtered = status === 'All' ? matching : matching.filter((o) => o.order_status === status)
  const pager = usePages(filtered, 10, [status, payment, farm, from, to, search].join('|'))
  const filteredTotal = filtered.reduce((s, o) => s + Number(o.total_amount), 0)

  async function run(order, action, question) {
    if (!window.confirm(question)) return
    setBusyId(order.order_id)
    setNotice(null)
    try {
      await action()
      await reload()
      setNotice({ type: 'ok', text: `Order ${orderNumber(order.order_id)} was updated.` })
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    }
    setBusyId(null)
  }

  function clearFilters() {
    setStatus('All')
    setPayment('all')
    setFarm('all')
    setFrom('')
    setTo('')
    setSearch('')
  }

  function exportCsv() {
    const header = ['Order no.', 'Date placed', 'Buyer', 'Buyer contact', 'Farm', 'Items', 'Total (PHP)', 'Payment method', 'Payment status', 'GCash reference', 'Delivery', 'Order status']
    const rows = filtered.map((o) => [
      orderNumber(o.order_id),
      formatDateTime(o.order_date),
      people[o.buyer_id]?.full_name ?? '',
      people[o.buyer_id]?.contact_number ?? '',
      farmLabel(people[o.farmer_id]),
      o.order_items.map((i) => `${i.products?.product_name ?? 'Product'} x ${i.quantity} ${i.products?.unit ?? ''}`.trim()).join('; '),
      Number(o.total_amount).toFixed(2),
      o.payment_method === 'COD' ? 'Cash' : 'GCash',
      o.payment_status,
      o.gcash_reference ?? '',
      o.delivery_option,
      o.order_status,
    ])
    downloadText(`efarm-orders-${todayManila()}.csv`, toCsv(header, rows))
  }

  function actionsFor(o) {
    const n = orderNumber(o.order_id)
    const open = ['Pending', 'Confirmed', 'Ready', 'OutForDelivery'].includes(o.order_status)
    const busy = busyId === o.order_id
    return [
      { label: openId === o.order_id ? 'Hide details' : 'View details', onClick: () => setOpenId(openId === o.order_id ? null : o.order_id) },
      o.order_status === 'Pending' && { label: 'Confirm order', disabled: busy, onClick: () => run(o, () => updateOrderStatus(o.order_id, 'Confirmed'), `Confirm ${n} for the farmer?`) },
      o.order_status === 'Confirmed' && o.delivery_option === 'Pickup' && { label: 'Mark ready for pick-up', disabled: busy, onClick: () => run(o, () => updateOrderStatus(o.order_id, 'Ready'), `Mark ${n} ready for pick-up? The buyer will be notified.`) },
      o.order_status === 'Confirmed' && o.delivery_option !== 'Pickup' && { label: 'Mark out for delivery', disabled: busy, onClick: () => run(o, () => updateOrderStatus(o.order_id, 'OutForDelivery'), `Mark ${n} as out for delivery? The buyer will be notified.`) },
      ['Confirmed', 'Ready', 'OutForDelivery'].includes(o.order_status) && { label: o.delivery_option === 'Pickup' ? 'Mark picked up' : 'Mark delivered', disabled: busy, onClick: () => run(o, () => updateOrderStatus(o.order_id, 'HandedOver'), `Record that ${n} was ${o.delivery_option === 'Pickup' ? 'picked up' : 'delivered'}? The buyer will be asked to confirm receiving it.`) },
      o.order_status === 'HandedOver' && { label: 'Close as completed', disabled: busy, onClick: () => run(o, () => updateOrderStatus(o.order_id, 'Completed'), `Close ${n} as completed without the buyer's confirmation? Use this only after checking with both sides.`) },
      o.order_status !== 'Cancelled' && o.payment_status === 'Unpaid' && { label: 'Mark as paid', disabled: busy, onClick: () => run(o, () => setPaymentStatus(o.order_id, 'Paid'), `Did the farmer confirm receiving ${peso(o.total_amount)} for ${n}?`) },
      o.order_status !== 'Cancelled' && o.payment_status === 'Paid' && { label: 'Undo paid', disabled: busy, onClick: () => run(o, () => setPaymentStatus(o.order_id, 'Unpaid'), `Change ${n} back to Unpaid?`) },
      open && rules.active && o.payment_status === 'Paid' && { label: 'Cancel with refund…', disabled: busy, onClick: () => setRefunding(o) },
      open && !(rules.active && o.payment_status === 'Paid') && { label: 'Cancel order', disabled: busy, onClick: () => run(o, () => updateOrderStatus(o.order_id, 'Cancelled'), `Cancel ${n}? The stock will be put back.${o.payment_status === 'Paid' ? ' This order is marked Paid, so the farmer must return the money to the buyer.' : ''}`) },
    ]
  }

  return (
    <div className="admin-page">
      <PageHead title="Orders" subtitle="Manage and track all customer orders.">
        <button type="button" className="admin-btn admin-btn--outline no-print" onClick={() => window.print()}><PrintIcon size={16} /> Print</button>
      </PageHead>

      <Panel title="All Orders" icon={CartIcon} subtitle="View, filter and manage customer orders. eFarm only records payments; money goes directly from buyer to farmer.">
        <div className="admin-tabs no-print" role="tablist" aria-label="Filter orders by status">
          {ORDER_FILTERS.map((name) => {
            const count = name === 'All' ? matching.length : matching.filter((o) => o.order_status === name).length
            return (
              <button key={name} type="button" role="tab" aria-selected={status === name}
                className={status === name ? 'admin-tab is-on' : 'admin-tab'} onClick={() => setStatus(name)}>
                {tabLabel(name)} ({count.toLocaleString('en-PH')})
              </button>
            )
          })}
        </div>

        <div className="admin-filters no-print">
          <label className="admin-input admin-input--grow">
            <SearchIcon size={16} />
            <span className="sr-only">Search orders</span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order ID, customer name, product..." />
          </label>
          <label className="admin-input">
            <span className="sr-only">Payment</span>
            <select value={payment} onChange={(e) => setPayment(e.target.value)}>
              <option value="all">All payments</option>
              <option value="Paid">Paid</option>
              <option value="Unpaid">Unpaid</option>
            </select>
          </label>
          <label className="admin-input">
            <span className="sr-only">Farm</span>
            <select value={farm} onChange={(e) => setFarm(e.target.value)}>
              <option value="all">All farms</option>
              {farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          <label className="admin-input admin-input--date">
            <span>From</span>
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="admin-input admin-input--date">
            <span>To</span>
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button type="button" className="admin-link" onClick={clearFilters}>Reset</button>
          <button type="button" className="admin-btn admin-btn--outline" onClick={exportCsv} disabled={filtered.length === 0}>
            Export <DownloadIcon size={16} />
          </button>
        </div>
        {datesWrong && <p className="admin-notice admin-notice--error">The “From” date is after the “To” date, so the dates are ignored.</p>}
        {notice && <p className={`admin-notice admin-notice--${notice.type}`} role="status">{notice.text}</p>}

        <p className="admin-summary">
          {filtered.length.toLocaleString('en-PH')} {filtered.length === 1 ? 'order' : 'orders'} · Total {peso(filteredTotal)}
          <span className="print-only"> · Printed {formatDateTime(new Date())}</span>
        </p>

        {filtered.length === 0 ? (
          <p className="admin-empty">{orders.length === 0 ? 'No orders have been placed yet.' : 'No orders match these filters.'}</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-orders-table">
              <thead>
                <tr><th>#</th><th>Order ID</th><th>Customer</th><th>Farm</th><th>Items</th><th>Total Amount</th><th>Payment</th><th>Status</th><th>Date</th><th className="no-print">Actions</th></tr>
              </thead>
              <tbody>
                {pager.shown.map((o, i) => {
                  const buyer = people[o.buyer_id]
                  return (
                    <Fragment key={o.order_id}>
                      <tr>
                        <td>{pager.start + i + 1}</td>
                        <td><strong>{orderNumber(o.order_id)}</strong></td>
                        <td>{buyer?.full_name ?? 'Buyer'}</td>
                        <td>{farmLabel(people[o.farmer_id])}</td>
                        <td>{itemsText(o)}</td>
                        <td>{peso(o.total_amount)}</td>
                        <td>{o.payment_method === 'COD' ? 'Cash' : 'GCash'} <Pill value={o.payment_status} /></td>
                        <td><Pill value={o.order_status} /></td>
                        <td>{shortDate(o.order_date)}</td>
                        <td className="no-print"><MoreMenu label={`Actions for ${orderNumber(o.order_id)}`} items={actionsFor(o)} /></td>
                      </tr>
                      {openId === o.order_id && (
                        <tr className="admin-detail-row">
                          <td colSpan={10}>
                            <div className="admin-detail">
                              <div>
                                <h3>Items</h3>
                                <ul>
                                  {o.order_items.map((item) => (
                                    <li key={item.order_item_id}>
                                      {item.products?.product_name ?? 'Product'} × {item.quantity} {item.products?.unit ?? ''} at {peso(item.unit_price)} = <strong>{peso(item.subtotal)}</strong>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                              <div>
                                <h3>Details</h3>
                                <p>Placed: {formatDateTime(o.order_date)}</p>
                                <p>Buyer: {buyer?.full_name ?? '—'}{buyer?.contact_number ? ` · ${buyer.contact_number}` : ''}</p>
                                <p>Farmer contact: {people[o.farmer_id]?.contact_number || '—'}</p>
                                <p>{o.delivery_option === 'Pickup' ? 'Buyer picks up' : `Door-to-Door, deliver to: ${o.delivery_address || buyer?.address || 'no address on file'}`}</p>
                                {o.contact_name && <p>Order contact: {o.contact_name} · {o.contact_number}</p>}
                                {o.delivery_instructions && <p>Delivery instructions: “{o.delivery_instructions}”</p>}
                                {o.payment_method === 'GCash' && <p>GCash reference: {o.gcash_reference || 'not entered yet'}{o.payment_submitted_at ? ` · sent ${formatDateTime(o.payment_submitted_at)}` : ''}</p>}
                                {o.payment_rejected_at && o.payment_status === 'Unpaid' && <p className="admin-danger-text">Not verified: {o.payment_reject_reason}</p>}
                                {o.payment_status === 'Paid' && <p>Paid {o.paid_at ? formatDateTime(o.paid_at) : ''}{o.payment_verified_by ? ` · verified by ${o.payment_verified_by === o.farmer_id ? 'the farmer' : people[o.payment_verified_by]?.full_name || 'an admin'}` : ''}</p>}
                                {o.refund_reference && <p>Refund recorded: {peso(o.refund_amount)} · ref {o.refund_reference}{o.refund_recorded_at ? ` · ${formatDateTime(o.refund_recorded_at)}` : ''}</p>}
                                {o.payment_due_at && o.payment_status === 'Unpaid' && o.order_status !== 'Cancelled' && <p>GCash payment deadline: {formatDateTime(o.payment_due_at)}</p>}
                                {o.auto_cancelled && <p>Cancelled automatically (no payment details by the deadline)</p>}
                                {o.notes && <p>Note: “{o.notes}”</p>}
                              </div>
                            </div>
                            {o.payment_method === 'GCash' && o.gcash_reference && <AdminProof order={o} />}
                            {['Pending', 'Confirmed', 'Ready', 'OutForDelivery'].concat('HandedOver').includes(o.order_status) && (
                              <p className="admin-note">Use the ••• actions only to help when the farmer cannot update the order. Please talk to the farmer first.</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager pager={pager} noun="orders" />
      </Panel>
      <RefundCancel order={refunding} onClose={() => setRefunding(null)} onDone={async (text) => { setRefunding(null); setNotice({ type: 'ok', text }); await reload() }} />
    </div>
  )
}

// Cancel a PAID order together with the refund record (only while the SQL 19 rules are on)
function RefundCancel({ order, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (order) { setReason(''); setAmount(Number(order.total_amount).toFixed(2)); setReference(''); setError('') } }, [order])
  async function go() {
    const found = checkRefundRecord({ amount, reference }, order.total_amount)
    if (reason.trim().length < 3) return setError('Give the buyer a reason.')
    if (Object.keys(found).length) return setError(Object.values(found)[0])
    setBusy(true); setError('')
    try {
      await cancelWithRefund(order.order_id, { reason, amount, reference })
      onDone(`${orderNumber(order.order_id)} was cancelled with a refund record. The buyer and the farmer were notified.`)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
    return undefined
  }
  return (
    <ConfirmDialog open={Boolean(order)} busy={busy} error={error} tone="danger" title="Cancel this paid order?"
      text={order ? `${orderNumber(order.order_id)} · ${peso(order.total_amount)} is already paid. Record the refund the farmer sent back to the buyer.` : ''}
      confirmLabel="Cancel with refund" busyLabel="Saving…" cancelLabel="Go back" onConfirm={go} onCancel={() => !busy && onClose()}>
      <div className="cf-field"><label htmlFor="arc-reason">Reason for the buyer</label><input id="arc-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></div>
      <div className="cf-field"><label htmlFor="arc-amount">Amount returned (₱)</label><input id="arc-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      <div className="cf-field"><label htmlFor="arc-ref">Refund reference</label><input id="arc-ref" value={reference} maxLength={60} placeholder="e.g. GCash reference of the refund" onChange={(e) => setReference(e.target.value)} /></div>
    </ConfirmDialog>
  )
}

// Proof of payment for admins: the buyer's receipt photo (private, short-lived link) and the payment history.
// Viewing it never changes the payment; only the farmer (or an admin, on Payments) marks it paid.
function AdminProof({ order }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let cancelled = false
    if (order.receipt_path) signedUrl(RECEIPT_BUCKET, order.receipt_path).then((u) => !cancelled && setUrl(u)).catch(() => {})
    return () => { cancelled = true }
  }, [order.receipt_path])
  return (
    <div className="admin-proof">
      <h3>Proof of payment</h3>
      <div className="admin-proof__row">
        {order.receipt_path ? (
          url ? <a href={url} target="_blank" rel="noreferrer" className="admin-proof__img"><img src={url} alt={`Receipt photo for ${orderNumber(order.order_id)}`} /><span>Open receipt ↗</span></a>
            : <span className="admin-muted">Loading receipt…</span>
        ) : <span className="admin-muted">No receipt photo was attached (reference only).</span>}
        <dl className="admin-proof__facts">
          <div><dt>Reference</dt><dd className="admin-mono">{order.gcash_reference}</dd></div>
          <div><dt>Amount due</dt><dd>{peso(order.total_amount)}</dd></div>
          <div><dt>Sent</dt><dd>{order.payment_submitted_at ? formatDateTime(order.payment_submitted_at) : '—'}</dd></div>
          <div><dt>Payment</dt><dd>{order.payment_status === 'Paid' ? 'Paid' : order.payment_rejected_at ? 'Not verified' : 'For verification'}</dd></div>
        </dl>
      </div>
      <PaymentHistory order={order} viewer="admin" />
    </div>
  )
}
