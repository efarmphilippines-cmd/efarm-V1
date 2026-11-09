// POST /api/send-emails   (Vercel server function — NOT part of the website bundle)
//
// Sends the order emails waiting in the database outbox (supabase/20_email_notifications.sql):
// order confirmed, order completed, refund processed (buyers) and new order (farmers).
//
//  * Nobody chooses what is sent: the DATABASE queues an email when an order or refund really
//    changes, and this function only sends what is queued. Calling it many times is harmless —
//    each email is taken by one call only (claim_email_jobs) and recorded (finish_email_job).
//  * It is woken up by the database (pg_net) right after an email is queued, every 10 minutes by
//    pg_cron for retries, and by the "Send queued emails now" button on Admin › Emails.
//  * No Supabase service-role key. It uses the public anon key plus EMAIL_JOB_SECRET, a long random
//    value that only Vercel and the database know (the database keeps only its hash).
//  * A failed email is recorded as "failed" and retried later; it never changes an order or refund.
//
// Vercel environment variables:
//   GMAIL_USER, GMAIL_APP_PASSWORD             (already set for the e-receipt)
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY  (already set; public values)
//   EMAIL_JOB_SECRET                           NEW — type "Secret"; the same value you saved in Supabase
//   SITE_URL                                   optional, default https://efarm-v1.vercel.app (used in email links)

import { buildEmail, validEmail } from './_emails.js'

async function rpc(env, name, args, fetchImpl) {
  const response = await fetchImpl(`${env.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: env.anonKey, Authorization: `Bearer ${env.anonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const text = await response.text()
  const body = text ? JSON.parse(text) : null
  if (!response.ok) throw new Error(body?.message || `Database error (${response.status})`)
  return body
}

// The whole job, without HTTP or Gmail details (so it can be tested with a fake mailer)
export async function processEmails({ env, fetchImpl = fetch, sendMail, limit = 10 }) {
  if (!env.url || !env.anonKey || !env.gmailUser || !env.gmailPassword || !env.secret) {
    return { code: 503, body: { ok: false, message: 'Order emails are not set up yet (missing Vercel settings).' } }
  }
  let jobs
  try {
    jobs = (await rpc(env, 'claim_email_jobs', { p_secret: env.secret, p_limit: limit }, fetchImpl)) || []
  } catch (error) {
    return { code: 502, body: { ok: false, message: error.message === 'Not allowed.' ? 'EMAIL_JOB_SECRET does not match the database.' : error.message } }
  }

  const result = { ok: true, sent: 0, failed: 0, skipped: 0 }
  for (const job of jobs) {
    const finish = (status, sentTo, error) =>
      rpc(env, 'finish_email_job', { p_secret: env.secret, p_email_id: job.email_id, p_result: status, p_sent_to: sentTo || null, p_error: error || null }, fetchImpl)
        .catch(() => {}) // if this fails, the email is taken again after 5 minutes
    const to = String(job.recipient_email || '').trim()
    if (!validEmail(to)) {
      await finish('skipped', null, 'No valid email address on this account.')
      result.skipped++
      continue
    }
    if (job.recipient_status && !['active', 'pending'].includes(job.recipient_status)) {
      await finish('skipped', null, `The account is ${job.recipient_status}.`)
      result.skipped++
      continue
    }
    try {
      const email = buildEmail(job, env.siteUrl)
      await sendMail({ from: `"eFarm" <${env.gmailUser}>`, to, replyTo: env.gmailUser, subject: email.subject, html: email.html, text: email.text })
    } catch (error) {
      await finish('failed', null, (error?.message || 'The email could not be sent.').slice(0, 280))
      result.failed++
      continue
    }
    await finish('sent', to)
    result.sent++
  }
  return { code: 200, body: result }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'Use POST.' })
  const env = {
    url: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    anonKey: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY,
    gmailUser: process.env.GMAIL_USER,
    gmailPassword: process.env.GMAIL_APP_PASSWORD,
    secret: process.env.EMAIL_JOB_SECRET,
    siteUrl: process.env.SITE_URL || 'https://efarm-v1.vercel.app',
  }
  let transporter = null
  const sendMail = async (message) => {
    if (!transporter) {
      const nodemailer = (await import('nodemailer')).default
      transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: env.gmailUser, pass: env.gmailPassword } })
    }
    return transporter.sendMail(message)
  }
  const result = await processEmails({ env, sendMail })
  return res.status(result.code).json(result.body)
}
