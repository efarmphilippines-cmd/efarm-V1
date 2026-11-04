// POST /api/send-receipt  { order_id }   (Vercel server function — NOT part of the website bundle)
//
// Emails the buyer's e-receipt from the eFarm Gmail account, at most once per order.
//  * It acts AS the logged-in farmer/admin (their Supabase login token is passed on). The database
//    function claim_receipt_email() checks that the caller is that order's farmer or an admin,
//    that the order is really marked Paid, and that the receipt was not sent yet.
//  * No Supabase service-role key is used. The only secret is the Gmail App Password, kept in the
//    Vercel environment variable GMAIL_APP_PASSWORD (type "Secret"), never in the website.
//  * A failed email is recorded (finish_receipt_email) and can be retried; it never changes the payment.
//
// Vercel environment variables:
//   GMAIL_USER           efarmphilippines@gmail.com
//   GMAIL_APP_PASSWORD   the 16-letter Google App Password (Secret)
//   VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY   (already set for the website; public values)

import { buildReceiptEmail } from './_receipt.js'

const json = (res, status, body) => res.status(status).json(body)

async function rpc(env, token, name, args, fetchImpl) {
  const response = await fetchImpl(`${env.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: env.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const text = await response.text()
  const body = text ? JSON.parse(text) : null
  if (!response.ok) {
    const error = new Error(body?.message || `Database error (${response.status})`)
    error.status = response.status === 401 ? 401 : 400
    throw error
  }
  return body
}

// The whole job, without HTTP or Gmail details (so it can be tested with a fake mailer)
export async function processReceipt({ orderId, token, env, fetchImpl = fetch, sendMail }) {
  if (!token) return { code: 401, body: { status: 'failed', message: 'Please log in again.' } }
  if (!Number.isInteger(orderId) || orderId <= 0) return { code: 400, body: { status: 'failed', message: 'Unknown order.' } }
  if (!env.url || !env.anonKey || !env.gmailUser || !env.gmailPassword) {
    return { code: 503, body: { status: 'failed', message: 'The e-receipt email is not set up yet (missing Vercel settings).' } }
  }

  let receipt
  try {
    receipt = await rpc(env, token, 'claim_receipt_email', { p_order_id: orderId }, fetchImpl)
  } catch (error) {
    return { code: error.status || 400, body: { status: 'failed', message: error.message } }
  }
  if (!receipt) return { code: 200, body: { status: 'already', message: 'The e-receipt was already sent.' } }

  const finish = (ok, message) => rpc(env, token, 'finish_receipt_email', { p_order_id: orderId, p_ok: ok, p_error: message || null }, fetchImpl).catch(() => {})
  if (!receipt.buyer_email || receipt.buyer_email.endsWith('@deleted.invalid')) {
    await finish(false, 'The buyer account has no email address (deleted account).')
    return { code: 200, body: { status: 'failed', message: 'The buyer account has no email address.' } }
  }

  try {
    const email = buildReceiptEmail(receipt)
    await sendMail({
      from: `"eFarm" <${env.gmailUser}>`,
      to: receipt.buyer_email,
      replyTo: env.gmailUser,
      subject: email.subject,
      html: email.html,
      text: email.text,
    })
  } catch (error) {
    const message = (error?.message || 'The email could not be sent.').slice(0, 280)
    await finish(false, message)
    return { code: 502, body: { status: 'failed', message } }
  }
  await finish(true)
  return { code: 200, body: { status: 'sent', message: `E-receipt sent to ${receipt.buyer_email}.` } }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { status: 'failed', message: 'Use POST.' })
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null
  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  } catch {
    return json(res, 400, { status: 'failed', message: 'Unknown order.' })
  }
  const env = {
    url: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    anonKey: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY,
    gmailUser: process.env.GMAIL_USER,
    gmailPassword: process.env.GMAIL_APP_PASSWORD,
  }
  let transporter = null
  const sendMail = async (message) => {
    if (!transporter) {
      const nodemailer = (await import('nodemailer')).default
      transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: env.gmailUser, pass: env.gmailPassword } })
    }
    return transporter.sendMail(message)
  }
  const result = await processReceipt({ orderId: Number(body.order_id), token, env, sendMail })
  return json(res, result.code, result.body)
}
