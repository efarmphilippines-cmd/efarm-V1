import { useState } from 'react'
import ConfirmDialog from '../ConfirmDialog'
import { setAccountActive, deleteAccount, accountLinks } from '../../lib/adminAccounts'

// Deactivate / Reactivate / Delete Account windows for ONE consumer or farmer account.
// The database functions (supabase/10_admin_accounts.sql) make the real decision and check
// everything again; these windows explain what will happen before anything is sent.
//   action: 'deactivate' | 'reactivate' | 'delete' | null
//   onDone(message, result): called after the database confirmed the change
export default function AccountActions({ person, action, data, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!person) return null
  const links = accountLinks(person, data)
  const isFarmer = person.user_role === 'farmer'
  const role = isFarmer ? 'farmer' : 'consumer'
  const openCount = links.open.length
  const emailOk = typed.trim().toLowerCase() === (person.email || '').toLowerCase()

  function close() {
    if (busy) return
    setReason('')
    setTyped('')
    setError('')
    onClose()
  }

  async function run() {
    setBusy(true)
    setError('')
    try {
      if (action === 'delete') {
        const result = await deleteAccount(person.user_id, typed, reason)
        setBusy(false)
        setReason('')
        setTyped('')
        onDone(result.mode === 'deleted'
          ? `The ${role} account was permanently deleted.`
          : `The ${role} account was deleted. Its ${links.orders.length} past ${links.orders.length === 1 ? 'order is' : 'orders are'} kept without personal details.`, result)
      } else {
        await setAccountActive(person.user_id, action === 'reactivate', reason)
        setBusy(false)
        setReason('')
        onDone(action === 'reactivate' ? `${person.full_name} was reactivated and can sign in again.` : `${person.full_name} was deactivated and can no longer sign in.`)
      }
    } catch (err) {
      setBusy(false)
      setError(err.message)
    }
  }

  const who = (
    <div className="confirm-dialog__who">
      <strong>{person.full_name}</strong>
      <span>{person.email}</span> · <span>{isFarmer ? `Farmer${person.farm_name ? `, ${person.farm_name}` : ''}` : 'Consumer'}</span>
    </div>
  )
  const reasonField = (
    <div>
      <label htmlFor="acc-action-reason">Reason <span className="cf-opt">(optional, saved in the activity log)</span></label>
      <textarea id="acc-action-reason" rows="2" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Requested by the account owner" />
    </div>
  )

  if (action === 'deactivate' || action === 'reactivate') {
    const deactivate = action === 'deactivate'
    return (
      <ConfirmDialog open busy={busy} error={error} tone={deactivate ? 'danger' : undefined}
        title={deactivate ? 'Deactivate this account?' : 'Reactivate this account?'}
        text={deactivate ? `The ${role} will be signed out and can no longer sign in. Nothing is deleted, and you can reactivate the account later.` : `The ${role} can sign in again${isFarmer ? ' and their shown products return to the shop' : ''}. Past orders are not changed.`}
        confirmLabel={deactivate ? 'Yes, Deactivate' : 'Yes, Reactivate'} busyLabel={deactivate ? 'Deactivating…' : 'Reactivating…'}
        onConfirm={run} onCancel={close}>
        {who}
        {deactivate && (
          <ul className="confirm-dialog__list">
            <li>Orders, payments and records are kept.</li>
            {isFarmer && <li>{links.activeProducts.length} shown {links.activeProducts.length === 1 ? 'product is' : 'products are'} hidden from buyers while deactivated.</li>}
          </ul>
        )}
        {deactivate && openCount > 0 && (
          <p className="confirm-dialog__warn">This account has {openCount} open {openCount === 1 ? 'order' : 'orders'} (Pending or Confirmed). {openCount === 1 ? 'It stays' : 'They stay'} open: complete or cancel {openCount === 1 ? 'it' : 'them'} in Orders.</p>
        )}
        <div className="confirm-dialog__fields">{reasonField}</div>
      </ConfirmDialog>
    )
  }

  if (action === 'delete') {
    const blocked = openCount > 0
    return (
      <ConfirmDialog open busy={busy} error={error} tone="danger"
        title="Are you sure you want to delete this account?"
        text={blocked
          ? `This account still has ${openCount} open ${openCount === 1 ? 'order' : 'orders'} (Pending or Confirmed), so it cannot be deleted yet. Complete or cancel ${openCount === 1 ? 'it' : 'them'} first, or deactivate the account instead.`
          : 'This cannot be undone.'}
        confirmLabel="Yes, Delete Account" busyLabel="Deleting…" confirmDisabled={blocked || !emailOk}
        onConfirm={run} onCancel={close}>
        {who}
        {!blocked && (
          links.hasHistory ? (
            <ul className="confirm-dialog__list">
              <li>The account has {links.orders.length} past {links.orders.length === 1 ? 'order' : 'orders'}, so those records are <strong>kept</strong> for reports: items, prices, amounts and payments.</li>
              <li>The sign-in, name, contact details, address{isFarmer ? ', farm details, crops' : ''} and photo are <strong>erased</strong>, also from their orders.</li>
              {isFarmer && <li>Products that were ordered stay hidden; the others are deleted.</li>}
              <li>The account is shown as “Deleted” and can never be reactivated.</li>
            </ul>
          ) : (
            <ul className="confirm-dialog__list">
              <li>The account has no orders, so it is <strong>permanently deleted</strong>: sign-in, profile{isFarmer ? `, ${links.products.length} ${links.products.length === 1 ? 'product' : 'products'}, crops` : ''} and notifications.</li>
              <li>The email address can be used to register again.</li>
            </ul>
          )
        )}
        {!blocked && (
          <div className="confirm-dialog__fields">
            <div>
              <label htmlFor="acc-delete-email">Type <strong>{person.email}</strong> to confirm</label>
              <input id="acc-delete-email" type="email" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} aria-invalid={typed !== '' && !emailOk} />
            </div>
            {reasonField}
          </div>
        )}
      </ConfirmDialog>
    )
  }
  return null
}
