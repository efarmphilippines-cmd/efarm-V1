import { useState } from 'react'
import { updateOrderStatus, setPaymentStatus, orderNumber } from '../lib/orders'
import { peso } from '../lib/pricing'
import ConfirmDialog from './ConfirmDialog'
import { sendReceipt } from '../lib/payments'

// The farmer's order buttons, with the SAME rules as before:
//   Pending   → Confirm order, Cancel order
//   Confirmed → Mark completed, Cancel order
//   not cancelled + Unpaid → Mark as paid (after receiving the cash / checking GCash) · Paid → Undo paid
// The database checks every move again (update_order_status / set_payment_status), so a button
// can never do more than the farmer is allowed to.
export default function FarmerOrderActions({ order, onResult, onChanged }) {
  const [asking, setAsking] = useState(null)
  const [busy, setBusy] = useState(false)
  const no = orderNumber(order.order_id)
  const cancelled = order.order_status === 'Cancelled'
  const open = order.order_status === 'Pending' || order.order_status === 'Confirmed'

  const actions = {
    confirm: { run: () => updateOrderStatus(order.order_id, 'Confirmed'), done: `Order ${no} was confirmed. The buyer was notified.` },
    complete: {
      run: () => updateOrderStatus(order.order_id, 'Completed'), done: `Order ${no} was marked as completed.`,
      title: 'Mark this order as completed?', text: `Only do this after ${no} was picked up or delivered.`, label: 'Yes, mark completed', busyLabel: 'Saving…',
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
      run: () => updateOrderStatus(order.order_id, 'Cancelled'), done: `Order ${no} was cancelled and the stock was put back.`,
      title: 'Cancel this order?', text: `${no} will be cancelled and the stock will be put back. This cannot be undone.`, label: 'Yes, cancel order', busyLabel: 'Cancelling…',
    },
  }

  async function run(key) {
    setBusy(true)
    try {
      await actions[key].run()
      let text = actions[key].done
      // Paid → email the buyer's e-receipt (sent at most once; a failed email never undoes the payment)
      if (key === 'paid') {
        const mail = await sendReceipt(order.order_id)
        text += mail.status === 'sent' ? ' The e-receipt was emailed to the buyer.'
          : mail.status === 'already' ? ''
          : ` The e-receipt was not emailed yet${mail.message ? `: ${mail.message}` : ''}. You can send it from the order page.`
      }
      onResult?.({ type: 'ok', text })
      setAsking(null)
      await onChanged?.()
    } catch (error) {
      onResult?.({ type: 'error', text: error.message })
      setAsking(null)
    }
    setBusy(false)
  }

  const ask = asking ? actions[asking] : null

  return (
    <>
      {order.order_status === 'Pending' && (
        <button type="button" className="cf-btn cf-btn--primary fo-btn" disabled={busy} onClick={() => run('confirm')}>Confirm order</button>
      )}
      {order.order_status === 'Confirmed' && (
        <button type="button" className="cf-btn cf-btn--primary fo-btn" disabled={busy} onClick={() => setAsking('complete')}>Mark completed</button>
      )}
      {!cancelled && order.payment_status === 'Unpaid' && (
        <button type="button" className="cf-btn cf-btn--ghost fo-btn fo-btn--paid" disabled={busy} onClick={() => setAsking('paid')}>Mark as paid</button>
      )}
      {!cancelled && order.payment_status === 'Paid' && (
        <button type="button" className="cf-link fo-link" disabled={busy} onClick={() => setAsking('unpaid')}>Undo paid</button>
      )}
      {open && (
        <button type="button" className="cf-link fo-link fo-link--danger" disabled={busy} onClick={() => setAsking('cancel')}>Cancel order</button>
      )}
      <ConfirmDialog
        open={Boolean(ask)}
        busy={busy}
        title={ask?.title ?? ''}
        text={ask?.text ?? ''}
        confirmLabel={ask?.label ?? 'Yes'}
        busyLabel={ask?.busyLabel ?? 'Saving…'}
        cancelLabel="Go back"
        onConfirm={() => run(asking)}
        onCancel={() => !busy && setAsking(null)}
      />
    </>
  )
}
