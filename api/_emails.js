// eFarm order emails: subject, HTML and plain text for the four outbox kinds
// (order_confirmed, order_completed, refund_processed, new_order).
// Built ONLY from the data that the database function claim_email_jobs() returns — no sample values.
// Same look as the e-receipt (api/_receipt.js): sage header, warm cream card, inline styles + tables,
// because many email apps ignore <style> blocks. One column, max 600px, so it reads well on phones.
// (Files starting with "_" are not separate Vercel functions.)

import { deliveryLabel, paymentLabel } from './_receipt.js'

const money = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const when = (value) =>
  value
    ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '—'
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there'

export const STATUS_TEXT = {
  Pending: 'Pending',
  Confirmed: 'Confirmed',
  Ready: 'Ready for pick-up',
  OutForDelivery: 'Out for delivery',
  HandedOver: 'Delivered / picked up',
  Completed: 'Completed',
  Cancelled: 'Cancelled',
}

// A real, deliverable address (deleted accounts get "...@deleted.invalid")
export function validEmail(address) {
  const a = String(address || '').trim()
  return a.length <= 254 && /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/i.test(a) && !/@deleted\.invalid$/i.test(a)
}

// Links into the website (the site uses normal paths; vercel.json sends them to the app)
export function links(job, site) {
  const base = String(site || 'https://efarm-v1.vercel.app').replace(/\/+$/, '')
  const id = job.order_id
  return {
    order: `${base}/orders/view?id=${id}`,
    rate: `${base}/orders/rate?id=${id}`,
    refund: job.refund?.refund_id ? `${base}/account/refunds?open=${job.refund.refund_id}` : `${base}/orders/view?id=${id}`,
    farmer: `${base}/farmer/orders/view?id=${id}`,
    home: base,
  }
}

// ---------- building blocks ----------
const C = { page: '#eef3e8', card: '#fffdf6', line: '#dfe7d8', soft: '#f4f8f0', head: '#33873a', ink: '#1f2a1c', body: '#4a574c', muted: '#5f6b5a', faint: '#7b877a', deep: '#24572a' }

const fact = (label, value) => `
            <tr>
              <td style="padding:4px 12px 4px 0;font-size:13px;color:${C.muted};width:42%;vertical-align:top;">${label}</td>
              <td style="padding:4px 0;font-size:13px;color:${C.ink};vertical-align:top;">${value}</td>
            </tr>`

const facts = (rows) => `
        <tr><td style="padding:12px 24px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.soft};border-radius:12px;">
            <tr><td style="padding:12px 16px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.filter(Boolean).join('')}
              </table>
            </td></tr>
          </table>
        </td></tr>`

const pill = (text, tone = 'ok') => {
  const t = tone === 'ok' ? ['#e3f1df', '#2c6e33'] : tone === 'warn' ? ['#fbf0d9', '#7a5410'] : ['#eceee9', '#4a574c']
  return `<span style="display:inline-block;background:${t[0]};color:${t[1]};border-radius:999px;padding:2px 10px;font-weight:600;font-size:12px;">${esc(text)}</span>`
}

function itemTable(items, { showPrice = true, qtyLabel = 'Qty' } = {}) {
  if (!items?.length) return ''
  const rows = items.map((i) => `
              <tr>
                <td style="padding:9px 8px 9px 0;border-bottom:1px solid #e6ece1;font-size:14px;color:${C.ink};">${esc(i.name)}</td>
                <td style="padding:9px 0;border-bottom:1px solid #e6ece1;font-size:14px;color:${C.body};text-align:center;white-space:nowrap;">${esc(i.quantity)} ${esc(i.unit || '')}</td>
                ${showPrice ? `<td style="padding:9px 0 9px 8px;border-bottom:1px solid #e6ece1;font-size:14px;color:${C.ink};text-align:right;white-space:nowrap;">${money(i.subtotal)}</td>` : ''}
              </tr>`).join('')
  return `
        <tr><td style="padding:4px 24px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <th align="left" style="padding:8px 0;border-bottom:2px solid ${C.line};font-size:12px;color:${C.muted};font-weight:600;">Product</th>
              <th style="padding:8px 0;border-bottom:2px solid ${C.line};font-size:12px;color:${C.muted};font-weight:600;">${qtyLabel}</th>
              ${showPrice ? `<th align="right" style="padding:8px 0;border-bottom:2px solid ${C.line};font-size:12px;color:${C.muted};font-weight:600;">Amount</th>` : ''}
            </tr>${rows}
          </table>
        </td></tr>`
}

const totalRow = (label, amount) => `
        <tr><td style="padding:10px 24px 4px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td style="padding:10px 0 2px;border-top:2px solid ${C.line};font-size:15px;font-weight:700;color:${C.ink};">${label}</td>
                <td align="right" style="padding:10px 0 2px;border-top:2px solid ${C.line};font-size:19px;font-weight:700;color:${C.deep};">${money(amount)}</td></tr>
          </table>
        </td></tr>`

const button = (href, label) => `
        <tr><td align="center" style="padding:20px 24px 6px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td style="border-radius:999px;background:${C.head};">
              <a href="${esc(href)}" style="display:inline-block;padding:12px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(label)}</a>
            </td>
          </tr></table>
          <p style="margin:10px 0 0;font-size:12px;color:${C.faint};">or open <a href="${esc(href)}" style="color:${C.head};">${esc(href.replace(/^https:\/\//, ''))}</a></p>
        </td></tr>`

const para = (html, size = 14) => `
        <tr><td style="padding:6px 24px;"><p style="margin:0;font-size:${size}px;line-height:1.6;color:${C.body};">${html}</p></td></tr>`

function layout({ title, eyebrow, heading, intro, body, footerNote }) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${C.page};font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};padding:20px 10px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.card};border:1px solid ${C.line};border-radius:16px;overflow:hidden;">
        <tr><td style="background:${C.head};background-image:linear-gradient(135deg,#3f9446,#2d7a34);padding:18px 24px;">
          <p style="margin:0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:0.01em;">eFarm</p>
          <p style="margin:2px 0 0;font-size:13px;color:#e3f1df;">Fresh from the farms of Sitio Gardunio, San Fabian</p>
        </td></tr>
        <tr><td style="padding:22px 24px 6px;">
          <p style="margin:0;font-size:12px;font-weight:600;color:${C.head};letter-spacing:0.06em;text-transform:uppercase;">${esc(eyebrow)}</p>
          <h1 style="margin:4px 0 8px;font-size:21px;line-height:1.3;color:${C.ink};">${heading}</h1>
          <p style="margin:0;font-size:14px;line-height:1.6;color:${C.body};">${intro}</p>
        </td></tr>${body}
        <tr><td style="padding:18px 24px 22px;">
          <p style="margin:0;padding-top:14px;border-top:1px solid ${C.line};font-size:12px;line-height:1.6;color:${C.faint};">${footerNote ? `${footerNote}<br>` : ''}This is an automatic message from eFarm about your account. Questions? Reply to this email.<br>eFarm · Sitio Gardunio, Brgy. Binday, San Fabian, Pangasinan</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

const textItems = (items, priced = true) => (items || []).map((i) => `- ${i.name}: ${i.quantity} ${i.unit || ''}${priced ? ` = ${money(i.subtotal)}` : ''}`.replace(/\s+=/, ' ='))

// ---------- A. order confirmed (buyer) ----------
function orderConfirmed(j, L) {
  const farm = j.farm_name || 'The farmer'
  const subject = `Your order ${j.order_no} was confirmed`
  const next = j.delivery_option === 'Pickup'
    ? 'The farm will prepare your order. We will let you know when it is ready for pick-up.'
    : 'The farm will prepare your order and let you know when it is out for delivery.'
  const html = layout({
    title: subject,
    eyebrow: 'Order confirmed',
    heading: `Good news, ${esc(firstName(j.recipient_name))}! Your order is confirmed.`,
    intro: `<strong>${esc(farm)}</strong> has confirmed your order <strong>${esc(j.order_no)}</strong>. ${esc(next)}`,
    body: facts([
      fact('Order no.', `<strong>${esc(j.order_no)}</strong>`),
      fact('Buyer', esc(j.recipient_name)),
      fact('Confirmed on', esc(when(j.confirmed_at || j.event_at))),
      fact('Order status', pill(STATUS_TEXT[j.order_status] || j.order_status, j.order_status === 'Cancelled' ? 'muted' : 'ok')),
      fact('Delivery', esc(deliveryLabel(j.delivery_option))),
      fact('Payment', `${esc(paymentLabel(j))} · ${j.payment_status === 'Paid' ? 'Paid' : 'Not paid yet'}`),
    ]) + itemTable(j.items) + totalRow('Order total', j.total_amount) + button(L.order, 'View order details'),
    footerNote: j.payment_method === 'GCash' && j.payment_status !== 'Paid' ? 'If you are paying by GCash, send your payment details from the order page so the farm can check them.' : '',
  })
  const text = [
    `Hi ${firstName(j.recipient_name)},`, '',
    `${farm} has confirmed your order ${j.order_no}. ${next}`, '',
    `Order: ${j.order_no}`, `Confirmed on: ${when(j.confirmed_at || j.event_at)}`, `Status: ${STATUS_TEXT[j.order_status] || j.order_status}`,
    `Delivery: ${deliveryLabel(j.delivery_option)}`, `Payment: ${paymentLabel(j)} · ${j.payment_status === 'Paid' ? 'Paid' : 'Not paid yet'}`, '',
    ...textItems(j.items), `Order total: ${money(j.total_amount)}`, '',
    `View your order: ${L.order}`, '', '— eFarm',
  ].join('\n')
  return { subject, html, text }
}

// ---------- C. order completed (buyer) ----------
function orderCompleted(j, L) {
  const subject = `Order ${j.order_no} is complete. Thank you!`
  const rate = j.has_unrated
    ? para(`Got a minute? A quick rating helps other buyers and lets ${esc(j.farm_name || 'the farm')} know how they did.`) + button(L.rate, 'Rate your products') +
      `<tr><td align="center" style="padding:0 24px 4px;"><a href="${esc(L.order)}" style="font-size:13px;color:${C.head};">View the completed order</a></td></tr>`
    : button(L.order, 'View completed order')
  const html = layout({
    title: subject,
    eyebrow: 'Order completed',
    heading: `Thank you for buying local, ${esc(firstName(j.recipient_name))}!`,
    intro: `Your order <strong>${esc(j.order_no)}</strong> from <strong>${esc(j.farm_name || 'the farm')}</strong> is now complete. We hope you enjoy your fresh produce.`,
    body: facts([
      fact('Order no.', `<strong>${esc(j.order_no)}</strong>`),
      fact('Buyer', esc(j.recipient_name)),
      fact('Completed on', esc(when(j.completed_at || j.event_at))),
      fact('Order status', pill('Completed')),
    ]) + itemTable(j.items) + totalRow('Order total', j.total_amount) + rate,
    footerNote: 'If something was wrong with this order, open it in eFarm to ask for help.',
  })
  const text = [
    `Hi ${firstName(j.recipient_name)},`, '',
    `Your order ${j.order_no} from ${j.farm_name || 'the farm'} is now complete. Thank you for buying local!`, '',
    `Completed on: ${when(j.completed_at || j.event_at)}`, '',
    ...textItems(j.items), `Order total: ${money(j.total_amount)}`, '',
    j.has_unrated ? `Rate your products: ${L.rate}` : null,
    `View the order: ${L.order}`, '', '— eFarm',
  ].filter((x) => x !== null).join('\n')
  return { subject, html, text }
}

// ---------- B. refund processed (buyer) ----------
// The database only knows that the farmer / eFarm RECORDED the refund with a reference.
// It cannot see GCash, so the email never says the money has arrived.
function refundProcessed(j, L) {
  const r = j.refund || {}
  const viaRequest = r.source === 'request'
  const subject = `Refund recorded for order ${j.order_no}`
  const affected = viaRequest
    ? itemTable((r.items || []).map((i) => ({ ...i })), { showPrice: false, qtyLabel: 'Qty refunded' })
    : para('The whole order was cancelled.', 13) + itemTable(j.items, { showPrice: true })
  const html = layout({
    title: subject,
    eyebrow: 'Refund processed',
    heading: `Hi ${esc(firstName(j.recipient_name))}, your refund has been recorded.`,
    intro: viaRequest
      ? `Your refund request <strong>${esc(r.refund_no)}</strong> for order <strong>${esc(j.order_no)}</strong> has been resolved, and a refund of <strong>${money(r.amount)}</strong> was recorded as sent to you.`
      : `Order <strong>${esc(j.order_no)}</strong> was cancelled, and a refund of <strong>${money(r.amount)}</strong> was recorded as sent to you.`,
    body: facts([
      fact('Order no.', `<strong>${esc(j.order_no)}</strong>`),
      viaRequest ? fact('Refund request', esc(r.refund_no)) : null,
      fact('Refund amount', `<strong>${money(r.amount)}</strong>`),
      fact('Refund reference', esc(r.reference)),
      fact('Recorded on', esc(when(r.recorded_at || j.event_at))),
      fact('Status', pill(viaRequest ? 'Resolved · refund recorded' : 'Cancelled · refund recorded')),
      r.message ? fact(viaRequest ? 'Note from eFarm' : 'Reason', esc(r.message)) : null,
    ]) + affected +
      para(`<strong>What to do next:</strong> please check your GCash (or the payment method used) for this refund using the reference above. eFarm records the refund details given by the farm or our team, but we cannot see GCash transfers ourselves. If you cannot find it, reply to this email or contact the farm and we will help.`, 13) +
      button(L.refund, viaRequest ? 'View refund details' : 'View order details'),
  })
  const text = [
    `Hi ${firstName(j.recipient_name)},`, '',
    viaRequest
      ? `Your refund request ${r.refund_no} for order ${j.order_no} has been resolved. A refund of ${money(r.amount)} was recorded as sent to you.`
      : `Order ${j.order_no} was cancelled. A refund of ${money(r.amount)} was recorded as sent to you.`, '',
    `Refund amount: ${money(r.amount)}`, `Refund reference: ${r.reference}`, `Recorded on: ${when(r.recorded_at || j.event_at)}`,
    r.message ? `${viaRequest ? 'Note from eFarm' : 'Reason'}: ${r.message}` : null, '',
    viaRequest ? 'Refunded items:' : 'Cancelled order items:',
    ...(viaRequest ? textItems(r.items, false) : textItems(j.items)), '',
    'Please check your GCash (or the payment method used) for this refund using the reference above. eFarm records the refund details given by the farm or our team, but cannot see GCash transfers. If you cannot find it, reply to this email or contact the farm and we will help.', '',
    `Details: ${L.refund}`, '', '— eFarm',
  ].filter((x) => x !== null).join('\n')
  return { subject, html, text }
}

// ---------- new order (farmer) ----------
// Only this farmer's order (one order = one farm). The buyer's name only; the address and phone
// number stay in the Farmer Hub.
function newOrder(j, L) {
  const subject = `New order ${j.order_no} for ${j.farm_name || 'your farm'}`
  const html = layout({
    title: subject,
    eyebrow: 'New order',
    heading: `Hi ${esc(firstName(j.recipient_name))}, you have a new order!`,
    intro: `<strong>${esc(j.buyer_name || 'A buyer')}</strong> ordered from <strong>${esc(j.farm_name || 'your farm')}</strong>. Please review it in the Farmer Hub and confirm it if you can fill it.`,
    body: facts([
      fact('Order no.', `<strong>${esc(j.order_no)}</strong>`),
      fact('Ordered on', esc(when(j.order_date))),
      fact('Buyer', esc(j.buyer_name || '—')),
      fact('Delivery', esc(deliveryLabel(j.delivery_option))),
      fact('Payment', esc(paymentLabel(j))),
      fact('Status', pill(STATUS_TEXT[j.order_status] || j.order_status, j.order_status === 'Pending' ? 'warn' : 'muted')),
    ]) + itemTable(j.items) + totalRow('Order total', j.total_amount) + button(L.farmer, 'Open in Farmer Hub'),
    footerNote: 'The buyer\'s contact and delivery details are in the Farmer Hub. Stock for these products was already reserved.',
  })
  const text = [
    `Hi ${firstName(j.recipient_name)},`, '',
    `You have a new order! ${j.buyer_name || 'A buyer'} ordered from ${j.farm_name || 'your farm'}. Please review it in the Farmer Hub.`, '',
    `Order: ${j.order_no}`, `Ordered on: ${when(j.order_date)}`, `Delivery: ${deliveryLabel(j.delivery_option)}`, `Payment: ${paymentLabel(j)}`, '',
    ...textItems(j.items), `Order total: ${money(j.total_amount)}`, '',
    `Open in Farmer Hub: ${L.farmer}`, '', '— eFarm',
  ].join('\n')
  return { subject, html, text }
}

const BUILDERS = { order_confirmed: orderConfirmed, order_completed: orderCompleted, refund_processed: refundProcessed, new_order: newOrder }

export function buildEmail(job, site) {
  const build = BUILDERS[job?.kind]
  if (!build) throw new Error(`Unknown email kind: ${job?.kind}`)
  return build(job, links(job, site))
}
