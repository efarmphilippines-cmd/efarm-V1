import { useCallback, useEffect, useState } from 'react'
import { updateOrderStatus, setPaymentStatus, cancelOrder, orderNumber, formatDateTime } from '../lib/orders'
import { peso } from '../lib/pricing'
import ConfirmDialog from './ConfirmDialog'
import { sendReceipt, rejectPayment, checkRejectReason } from '../lib/payments'
import { useCancellationRules, fetchCancelRequests, decideCancellation, cancelWithRefund, checkRefundRecord } from '../lib/cancellations'

// The farmer's order buttons (order tracking, SQL 16):
//   Pending   → Confirm order, Cancel order
//   Confirmed → Ready for pick-up (pick-up) | Out for delivery (delivery), "Already picked up / delivered? Record it", Cancel order
//   Ready / Out for delivery → Mark picked up | Mark delivered, Cancel order
//   Delivered / picked up → waits for the buyer to confirm (the farmer cannot set Completed)
//   SQL 19 (only while the new cancellation rules are on): Approve / Decline the buyer's cancellation
//   request; a PAID order is cancelled only with a refund record (amount + reference).
//   not cancelled + Unpaid → Mark as paid (after receiving the cash / checking GCash) · Paid → Undo paid
// The database checks every move again (update_order_status / set_payment_status), so a button
// can never do more than the farmer is allowed to.
export default function FarmerOrderActions({ order, onResult, onChanged }) {
  const [asking, setAsking] = useState(null)
  const [cashToo, setCashToo] = useState(false) // COD: "I also received the cash" at handover
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const rules = useCancellationRules()
  const [requests, setRequests] = useState([])
  const [refund, setRefund] = useState({ amount: '', reference: '' })
  const [refundErrors, setRefundErrors] = useState({})
  const loadRequests = useCallback(() => fetchCancelRequests(order.order_id).then(setRequests).catch(() => setRequests([])), [order.order_id])
  useEffect(() => { loadRequests() }, [loadRequests, order.order_status])
  const pendingReq = requests.find((r) => r.status === 'Pending')
  const needsRefund = rules.active && order.payment_status === 'Paid'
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
      run: () => (needsRefund ? cancelWithRefund(order.order_id, { reason, ...refund }) : cancelOrder(order.order_id, reason)),
      done: `Order ${no} was cancelled and the stock was put back.${needsRefund ? ' The refund was recorded.' : ''} The buyer was notified.`,
      title: 'Cancel this order?',
      text: needsRefund
        ? `${no} is already paid. Return the money to the buyer first, then record the refund here. The order is cancelled and the stock put back.`
        : `${no} will be cancelled and the stock will be put back. This cannot be undone.`,
      label: 'Yes, cancel order', busyLabel: 'Cancelling…',
      reason: { label: needsRefund ? 'Reason for the buyer' : 'Reason for the buyer (optional)', placeholder: 'e.g. Sold out after the typhoon', required: needsRefund, min: 3 },
      refund: needsRefund,
    },
    approveReq: {
      run: () => decideCancellation(pendingReq.request_id, { approve: true, reply: reason, ...(needsRefund ? refund : {}) }),
      done: `The cancellation of ${no} was approved.${needsRefund ? ' The refund was recorded.' : ''} The buyer was notified.`,
      title: 'Approve the cancellation?',
      text: needsRefund
        ? `${no} is already paid. Return the money to the buyer first, then record the refund here. The order is cancelled and the stock put back.`
        : `${no} will be cancelled and the stock will be put back.`,
      label: 'Yes, approve', busyLabel: 'Saving…',
      reason: { label: 'Message to the buyer (optional)', placeholder: 'e.g. No problem, see you next time', required: false },
      refund: needsRefund,
    },
    declineReq: {
      run: () => decideCancellation(pendingReq.request_id, { approve: false, reply: reason }),
      done: `You declined the cancellation request for ${no}. The buyer was told why.`,
      title: 'Decline the cancellation request?',
      text: `${no} stays active. Tell the buyer why (for example, it is already packed or on the way).`,
      label: 'Decline request', busyLabel: 'Saving…',
      reason: { label: 'Why are you declining?', placeholder: 'e.g. Already packed and on the way to the pick-up point', required: true, min: 5 },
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
      const problem = key === 'reject' ? checkRejectReason(reason)
        : reason.trim().length < (actions[key].reason.min || 5) ? 'Please write a short reason for the buyer.' : ''
      setReasonError(problem)
      if (problem) return
    }
    if (actions[key].refund) {
      const found = checkRefundRecord(refund, order.total_amount)
      setRefundErrors(found)
      if (Object.keys(found).length) return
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
      await loadRequests()
      await onChanged?.()
    } catch (error) {
      onResult?.({ type: 'error', text: error.message })
      setAsking(null)
    }
    setBusy(false)
  }

  const ask = asking ? actions[asking] : null
  const open_ = (key) => { setReason(''); setReasonError(''); setCashToo(false); setRefund({ amount: String(Number(order.total_amount).toFixed(2)), reference: '' }); setRefundErrors({}); setAsking(key) }
  const cashAtHandover = order.payment_method === 'COD' && order.payment_status === 'Unpaid'
  const canReject = !cancelled && order.payment_method === 'GCash' && order.payment_status === 'Unpaid' && order.gcash_reference && !order.payment_rejected_at

  return (
    <>
      {pendingReq && open && (
        <div className="fo-request" role="status">
          <p><strong>The buyer asked to cancel</strong> on {formatDateTime(pendingReq.created_at)}: “{pendingReq.reason}”</p>
          <div className="fo-request__actions">
            <button type="button" className="cf-btn cf-btn--primary fo-btn" disabled={busy} onClick={() => open_('approveReq')}>Approve cancellation</button>
            <button type="button" className="cf-btn cf-btn--ghost fo-btn" disabled={busy} onClick={() => open_('declineReq')}>Decline</button>
          </div>
        </div>
      )}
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
        tone={asking === 'reject' || asking === 'cancel' || asking === 'declineReq' ? 'danger' : undefined}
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
        {ask?.refund && (
          <fieldset className="fo-refund">
            <legend>Refund record</legend>
            <div className="cf-field">
              <label htmlFor="fo-refund-amount">Amount returned to the buyer (₱)</label>
              <input id="fo-refund-amount" type="number" min="0" step="0.01" value={refund.amount} aria-invalid={Boolean(refundErrors.amount)}
                onChange={(e) => { setRefund((r) => ({ ...r, amount: e.target.value })); setRefundErrors((x) => ({ ...x, amount: '' })) }} />
              {refundErrors.amount && <p className="cf-error">{refundErrors.amount}</p>}
            </div>
            <div className="cf-field">
              <label htmlFor="fo-refund-ref">GCash reference of the refund, or how the cash was returned</label>
              <input id="fo-refund-ref" maxLength={60} value={refund.reference} placeholder="e.g. 7012345678901 or Cash returned on 12 Nov" aria-invalid={Boolean(refundErrors.reference)}
                onChange={(e) => { setRefund((r) => ({ ...r, reference: e.target.value })); setRefundErrors((x) => ({ ...x, reference: '' })) }} />
              {refundErrors.reference && <p className="cf-error">{refundErrors.reference}</p>}
            </div>
          </fieldset>
        )}
      </ConfirmDialog>
    </>
  )
}
