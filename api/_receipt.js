// eFarm e-receipt email: subject, HTML and plain text, built from the data that the database
// function claim_receipt_email() returns. (Files starting with "_" are not separate Vercel functions.)
// Plain inline styles + tables, because many email apps ignore <style> blocks.

const money = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const when = (value) =>
  value
    ? new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : '—'
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export function deliveryLabel(option) {
  return option === 'Pickup' ? 'Pick Up at the Farm' : 'Door-to-Door Delivery'
}

export function paymentLabel(r) {
  if (r.payment_method === 'GCash') return 'GCash'
  return r.delivery_option === 'Pickup' ? 'Cash on Pickup' : 'Cash on Delivery'
}

export function buildReceiptEmail(r) {
  const items = r.items || []
  const subtotal = items.reduce((sum, i) => sum + Number(i.subtotal), 0)
  const farm = r.farm_name || r.farmer_name
  const subject = `eFarm e-Receipt ${r.receipt_no} · Order ${r.order_no}`
  const rows = items.map((i) => `
          <tr>
            <td style="padding:10px 0;border-bottom:1px solid #e6ece1;font-size:14px;color:#1f2a1c;">${esc(i.name)}</td>
            <td style="padding:10px 0;border-bottom:1px solid #e6ece1;font-size:14px;color:#4a574c;text-align:center;">${esc(i.quantity)} ${esc(i.unit || '')}</td>
            <td style="padding:10px 0;border-bottom:1px solid #e6ece1;font-size:14px;color:#4a574c;text-align:right;">${money(i.unit_price)}</td>
            <td style="padding:10px 0;border-bottom:1px solid #e6ece1;font-size:14px;color:#1f2a1c;text-align:right;">${money(i.subtotal)}</td>
          </tr>`).join('')
  const fact = (label, value) => `
          <tr>
            <td style="padding:4px 0;font-size:13px;color:#5f6b5a;width:150px;vertical-align:top;">${label}</td>
            <td style="padding:4px 0;font-size:13px;color:#1f2a1c;">${value}</td>
          </tr>`
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef3e8;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3e8;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fffdf6;border:1px solid #dfe7d8;border-radius:16px;overflow:hidden;">
        <tr><td style="background:#33873a;padding:20px 28px;">
          <p style="margin:0;font-size:22px;font-weight:700;color:#ffffff;letter-spacing:0.01em;">eFarm</p>
          <p style="margin:2px 0 0;font-size:13px;color:#e3f1df;">Fresh from the farms of Sitio Gardunio, San Fabian</p>
        </td></tr>
        <tr><td style="padding:24px 28px 8px;">
          <p style="margin:0;font-size:12px;font-weight:600;color:#33873a;letter-spacing:0.06em;text-transform:uppercase;">e-Receipt</p>
          <h1 style="margin:4px 0 6px;font-size:22px;color:#1f2a1c;">Thank you for your payment, ${esc(r.buyer_name)}!</h1>
          <p style="margin:0;font-size:14px;line-height:1.55;color:#4a574c;">${esc(farm)} confirmed your payment for order <strong>${esc(r.order_no)}</strong>.</p>
        </td></tr>
        <tr><td style="padding:12px 28px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8f0;border-radius:12px;padding:12px 16px;">
            ${fact('Receipt no.', `<strong>${esc(r.receipt_no)}</strong>`)}
            ${fact('Order no.', esc(r.order_no))}
            ${fact('Order date', esc(when(r.order_date)))}
            ${fact('Paid', esc(when(r.paid_at)))}
            ${fact('Buyer', `${esc(r.buyer_name)}<br><span style="color:#5f6b5a;">${esc(r.buyer_email)}</span>`)}
            ${fact('Farmer', `${esc(r.farmer_name)}${r.farm_name ? ` · ${esc(r.farm_name)}` : ''}`)}
            ${fact('Delivery', esc(deliveryLabel(r.delivery_option)) + (r.delivery_address ? `<br><span style="color:#5f6b5a;">${esc(r.delivery_address)}</span>` : ''))}
          </table>
        </td></tr>
        <tr><td style="padding:8px 28px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <th align="left" style="padding:8px 0;border-bottom:2px solid #dfe7d8;font-size:12px;color:#5f6b5a;font-weight:600;">Product</th>
              <th style="padding:8px 0;border-bottom:2px solid #dfe7d8;font-size:12px;color:#5f6b5a;font-weight:600;">Qty</th>
              <th align="right" style="padding:8px 0;border-bottom:2px solid #dfe7d8;font-size:12px;color:#5f6b5a;font-weight:600;">Price</th>
              <th align="right" style="padding:8px 0;border-bottom:2px solid #dfe7d8;font-size:12px;color:#5f6b5a;font-weight:600;">Amount</th>
            </tr>${rows}
          </table>
        </td></tr>
        <tr><td style="padding:12px 28px 4px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td style="padding:3px 0;font-size:14px;color:#4a574c;">Subtotal</td><td align="right" style="padding:3px 0;font-size:14px;color:#1f2a1c;">${money(subtotal)}</td></tr>
            <tr><td style="padding:3px 0;font-size:14px;color:#4a574c;">Delivery fee</td><td align="right" style="padding:3px 0;font-size:14px;color:#4a574c;">${r.delivery_option === 'Pickup' ? 'None (pick up)' : 'Arranged with the farmer (not included)'}</td></tr>
            <tr><td style="padding:3px 0;font-size:14px;color:#4a574c;">Payment method</td><td align="right" style="padding:3px 0;font-size:14px;color:#1f2a1c;">${esc(paymentLabel(r))}</td></tr>
            ${r.gcash_reference ? `<tr><td style="padding:3px 0;font-size:14px;color:#4a574c;">Reference no.</td><td align="right" style="padding:3px 0;font-size:14px;color:#1f2a1c;">${esc(r.gcash_reference)}</td></tr>` : ''}
            <tr><td style="padding:3px 0;font-size:14px;color:#4a574c;">Payment status</td><td align="right" style="padding:3px 0;font-size:14px;"><span style="background:#e3f1df;color:#2c6e33;border-radius:999px;padding:2px 10px;font-weight:600;">Paid</span></td></tr>
            <tr><td style="padding:12px 0 4px;border-top:2px solid #dfe7d8;font-size:16px;font-weight:700;color:#1f2a1c;">Total paid</td><td align="right" style="padding:12px 0 4px;border-top:2px solid #dfe7d8;font-size:20px;font-weight:700;color:#24572a;">${money(r.total_amount)}</td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:16px 28px 24px;">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#7b877a;">You can also view this receipt anytime in eFarm under My Orders. This e-receipt confirms the payment recorded on eFarm; it is not a BIR official receipt. Questions? Reply to this email or contact the farm.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
  const text = [
    `eFarm e-Receipt ${r.receipt_no}`,
    `Order ${r.order_no} · ordered ${when(r.order_date)} · paid ${when(r.paid_at)}`,
    `Buyer: ${r.buyer_name} <${r.buyer_email}>`,
    `Farmer: ${r.farmer_name}${r.farm_name ? ` (${r.farm_name})` : ''}`,
    '',
    ...items.map((i) => `- ${i.name}: ${i.quantity} ${i.unit || ''} × ${money(i.unit_price)} = ${money(i.subtotal)}`),
    '',
    `Subtotal: ${money(subtotal)}`,
    `Delivery: ${deliveryLabel(r.delivery_option)} (fee ${r.delivery_option === 'Pickup' ? 'none' : 'arranged with the farmer, not included'})`,
    `Payment: ${paymentLabel(r)}${r.gcash_reference ? ` · Ref ${r.gcash_reference}` : ''} · PAID`,
    `Total paid: ${money(r.total_amount)}`,
    '',
    'This e-receipt confirms the payment recorded on eFarm; it is not a BIR official receipt.',
  ].join('\n')
  return { subject, html, text }
}
