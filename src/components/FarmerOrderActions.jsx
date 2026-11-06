import { useState } from 'react'
import { updateOrderStatus, setPaymentStatus, cancelOrder, orderNumber } from '../lib/orders'
import { peso } from '../lib/pricing'
import ConfirmDialog from './ConfirmDialog'
import { sendReceipt, rejectPayment, checkRejectReason } from '../lib/payments'

// The farmer's order buttons (order tracking, SQL 16):
//   Pending   → Confirm order, Cancel order
//   Confirmed → Ready for pick-up (pick-up) | Out for delivery (delivery), "Already picked up / delivered? Record it", Cancel order
//   Ready / Out for delivery → Mark picked up | Mark delivered, Cancel order
//   Delivered / picked up → waits for the buyer to confirm (the farmer cannot set Completed)
//   not cancelled + Unpaid → Mark as paid (after receiving the cash / checking GCash) · Paid → Undo paid
// The database checks every move again (update_order_status / set_payment_status), so a button
// can never do more than the farmer is allowed to.
export default function FarmerOrderActions({ order, onResult, onChanged }) {
  const [asking, setAsking] = useState(null)
  const [cashToo, setCashToo] = useState(false) // COD: "I also received the cash" at handover
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const no = orderNumber(order.order_id)
  const cancelled = order.order_status === 'Cancelled'
  const open = ['Pending', 'Confirmed', 'Ready', 'OutForDelivery'].includes(order.order_status)
  const pickup = order.delivery_option === 'Pickup'
  const handName = pickup ? 'picked up' : 'delivered'

  const actions = {
    confirm: { run: () => updateOrderStatus(order.order_id, 'Confirmed'), done: `Order ${no} was confirmed. The buyer was notified.` },
    ready: {
      run: () => updateOrderStatus(order.order_id, 'Ready'), done: `Order ${no} is ready for pick-up. The buyer was notified.`,
      title: 'Is the order ready for pick-up?', text: `The buyer will be told that ${no} is packed and can be picked up. Remember to agree on the pick-up time.`, label: 'Yes, it is ready', busyLabel: 'Saving…',
    },
    out: {
      run: () => updateOrderStatus(order.order_id, 'OutForDelivery'), done: `Order ${no} is out for delivery. The buyer was notified.`,
      title: 'Leaving to deliver this order?', text: `The buyer will be told that ${no} is on the way.`, label: 'Yes, out for delivery', busyLabel: 'Saving…',
    },
    handed: {
      run: async () => {
        await updateOrderStatus(order.order_id, 'HandedOver')
        if (cashToo) await setPaymentStatus(order.order_id, 'Paid')
      },
      done: `Order ${no} was recorded as ${handName}${cashToo ? ' and the cash payment as received' : ''}. The buyer was asked to confirm receiving it.`,
      title: `Did the buyer get the order (${handName})?`,
      text: `Only do this after ${no} was ${pickup ? 'handed to the buyer at the pick-up place' : 'delivered to the buyer'}. Your name and the time are recorded. The order completes when the buyer confirms (or automatically 7 days later if they report no problem).`,
      label: `Yes, ${handName}`, busyLabel: 'Saving…',
    },
    paid: {
      run: () => setPaymentStatus(order.order_id, 'Paid'), done: `Payment for ${no} was marked as paid. The buyer was notified.`,
      title: 'Did you receive the payment?',
      text: order.payment_method === 'GCash'
        ? `Check that ${peso(order.total_amount)} with reference ${order.gcash_reference || '(none yet)'} arrived in your own GCash app first.`
        : `Only mark it paid after you received ${peso(order.total_amount)} in cash.`,
      label: 'Yes, I received it', busyLabel: 'Saving…',
    },
    unpaid: {
      run: () => setPaymentStatus(order.order_id, 'Unpaid'), done: `Payment for ${no} was changed back to Unpaid.`,
      title: 'Change the payment back to Unpaid?', text: 'Use this only if it was marked as paid by mistake.', label: 'Yes, change to Unpaid', busyLabel: 'Saving…',
    },
    cancel: {
      run: () => cancelOrder(order.order_id, reason), done: `Order ${no} was cancelled and the stock was put back. The buyer was notified.`,
      title: 'Cancel this order?', text: `${no} will be cancelled and the stock will be put back. This cannot be undone.`, label: 'Yes, cancel order', busyLabel: 'Cancelling…',
      reason: { label: 'Reason for the buyer (optional)', placeholder: 'e.g. Sold out after the typhoon', required: false },
    },
    reject: {
      run: () => rejectPayment(order.order_id, reason), done: `The payment for ${no} was marked as not verified. The buyer was asked to check and send the details again.`,
      title: 'Payment not found?',
      text: `Use this only after checking your GCash app: ${peso(order.total_amount)} with reference ${order.gcash_reference || '—'} did not arrive. The order stays Unpaid and the buyer can send corrected details.`,
      label: 'Mark as not verified', busyLabel: 'Saving…',
      reason: { label: 'What should the buyer check?', placeholder: 'e.g. No payment with this reference arrived in my GCash', required: true },
    },
  }

  async function run(key) {
    if (actions[key].reason?.required) {
      const problem = checkRejectReason(reason)
      setReasonError(problem)
      if (problem) return
    }
    setBusy(true)
    try {
      await actions[key].run()
      let text = actions[key].done
      // Paid → email the buyer's e-receipt (sent at most once; a failed email never undoes the payment)
      if (key === 'paid' || (key === 'handed' && cashToo)) {
        const mail = await sendReceipt(order.order_id)
        text += mail.status === 'sent' ? ' The e-receipt was emailed to the buyer.'
          : mail.status === 'already' ? ''
          : ` The e-receipt was not emailed yet${mail.message ? `: ${mail.message}` : ''}. You can send it from the order page.`
      }
      onResult?.({ type: 'ok', text })
      setAsking(null)
      setReason('')
      await onChanged?.()
    } catch (error) {
      onResult?.({ type: 'error', text: error.message })
      setAsking(null)
    }
    setBusy(false)
  }

  const ask = asking ? actions[asking] : null
  const open_ = (key) => { setReason(''); setReasonError(''); setCashToo(false); setAsking(key) }
  const cashAtHandover = order.payment_method === 'COD' && order.payment_status === 'Unpaid'
  const canReject = !cancelled && order.payment_method === 'GCash' && order.payment_status === 'Unpaid' && order.gcash_reference && !order.payment_rejected_at

  return (
    <>
      {order.order_status === 'Pending' && (
        <button type="button" className="cf-btn cf-btn--primary fo-btn" disabled={busy} onClick={() => run('confirm')}>Confirm order</button>
      )}
      {order.order_status === 'Confirmed' && pickup && (
        <button type="button" className="cf-btn cf-btn--primary fo-btn" disabled={busy} onClick={() => open_('ready')}>Ready for pick-up</button>
      )}
      {order.order_status === 'Confirmed' && !pickup && (
        <button type="button" className="cf-btn cf-btn--primary fo-btn" disabled={busy} onClick={() => open_('out')}>Out for delivery</button>
      )}
      {['Ready', 'OutForDelivery'].includes(order.order_status) && (
        <button type="button" className="cf-btn cf-btn--primary fo-btn" disabled={busy} onClick={() => open_('handed')}>{pickup ? 'Mark picked up' : 'Mark delivered'}</button>
      )}
      {order.order_status === 'Confirmed' && (
        <button type="button" className="cf-link fo-link" disabled={busy} onClick={() => open_('handed')}>Already {handName}? Record it</button>
      )}
      {order.order_status === 'HandedOver' && (
        <p className="cf-hint fo-wait">{order.payment_status === 'Paid'
          ? `${pickup ? 'Picked up' : 'Delivered'}. Waiting for the buyer to confirm receiving it (completes automatically 7 days after handover if no problem is reported).`
          : `${pickup ? 'Picked up' : 'Delivered'}. Record the payment when you receive it: the buyer can confirm receipt only after the payment is recorded.`}</p>
      )}
      {!cancelled && order.payment_status === 'Unpaid' && (
        <button type="button" className="cf-btn cf-btn--ghost fo-btn fo-btn--paid" disabled={busy} onClick={() => open_('paid')}>{order.payment_method === 'GCash' ? 'Confirm payment' : 'Mark as paid'}</button>
      )}
      {canReject && (
        <button type="button" className="cf-link fo-link fo-link--danger" disabled={busy} onClick={() => open_('reject')}>Payment not found</button>
      )}
      {!cancelled && order.payment_status === 'Paid' && (
        <button type="button" className="cf-link fo-link" disabled={busy} onClick={() => open_('unpaid')}>Undo paid</button>
      )}
      {open && (
        <button type="button" className="cf-link fo-link fo-link--danger" disabled={busy} onClick={() => open_('cancel')}>Cancel order</button>
      )}
      <ConfirmDialog
        open={Boolean(ask)}
        busy={busy}
        title={ask?.title ?? ''}
        text={ask?.text ?? ''}
        confirmLabel={ask?.label ?? 'Yes'}
        busyLabel={ask?.busyLabel ?? 'Saving…'}
        cancelLabel="Go back"
        tone={asking === 'reject' || asking === 'cancel' ? 'danger' : undefined}
        onConfirm={() => run(asking)}
        onCancel={() => !busy && setAsking(null)}
      >
        {asking === 'handed' && cashAtHandover && (
          <label className="fo-cash">
            <input type="checkbox" checked={cashToo} onChange={(e) => setCashToo(e.target.checked)} />
            <span>I also received the cash payment of <strong>{peso(order.total_amount)}</strong></span>
          </label>
        )}
        {ask?.reason && (
          <div className="cf-field fo-reason">
            <label htmlFor="fo-reason">{ask.reason.label}</label>
            <textarea id="fo-reason" rows={3} maxLength={300} value={reason} placeholder={ask.reason.placeholder}
              aria-invalid={Boolean(reasonError)} onChange={(e) => { setReason(e.target.value); setReasonError('') }} />
            {reasonError && <p className="cf-error">{reasonError}</p>}
          </div>
        )}
      </ConfirmDialog>
    </>
  )
}
