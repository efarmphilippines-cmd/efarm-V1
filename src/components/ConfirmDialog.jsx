import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './ConfirmDialog.css'

// A proper confirmation window (instead of the browser's confirm()).
//   open, busy        : shown / working (while busy the window cannot be closed)
//   title, text       : "Are you sure?" and the explanation
//   children          : extra content (e.g. a short order summary)
//   error             : message shown inside the window when the action failed
//   confirmLabel, busyLabel, cancelLabel
//   onConfirm, onCancel
//   tone='danger'     : warning icon and a red confirm button (account deletion etc.)
//   confirmDisabled   : keeps the confirm button off until the admin completes a step (e.g. types the email)
// Escape or a click outside = Cancel. Focus starts on Cancel (the safe choice) and stays inside the window.
export default function ConfirmDialog({ open, busy, title, text, children, error, confirmLabel, busyLabel, cancelLabel = 'Cancel', onConfirm, onCancel, tone, confirmDisabled }) {
  const [shown, setShown] = useState(open)
  const [closing, setClosing] = useState(false)
  const boxRef = useRef(null)
  const cancelRef = useRef(null)
  const returnFocusRef = useRef(null)

  // Keep it on screen for a short closing animation
  useEffect(() => {
    if (open) {
      returnFocusRef.current = document.activeElement
      setShown(true)
      setClosing(false)
      return undefined
    }
    if (!shown) return undefined
    setClosing(true)
    const timer = setTimeout(() => {
      setShown(false)
      setClosing(false)
      returnFocusRef.current?.focus?.()
    }, 160)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (open && shown) cancelRef.current?.focus()
  }, [open, shown])

  // Escape closes; Tab stays inside the window; the page behind does not scroll
  useEffect(() => {
    if (!open) return undefined
    function onKey(event) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault()
        onCancel()
      }
      if (event.key === 'Tab' && boxRef.current) {
        const items = [...boxRef.current.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled])')]
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = before
      document.removeEventListener('keydown', onKey)
    }
  }, [open, busy, onCancel])

  if (!shown) return null

  return createPortal(
    <div className={`confirm-dialog${tone === 'danger' ? ' confirm-dialog--danger' : ''}${closing ? ' is-closing' : ''}`}>
      <div className="confirm-dialog__backdrop" onClick={() => !busy && onCancel()} aria-hidden="true" />
      <div className="confirm-dialog__box" ref={boxRef} role="alertdialog" aria-modal="true"
        aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-text" aria-busy={busy}>
        <span className="confirm-dialog__icon" aria-hidden="true">
          {tone === 'danger' ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </svg>
          ) : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 10a4 4 0 0 1-8 0" />
            <path d="M3.103 6.034h17.794" />
            <path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" />
          </svg>
          )}
        </span>
        <h2 id="confirm-dialog-title">{title}</h2>
        <p id="confirm-dialog-text" className="confirm-dialog__text">{text}</p>
        {children}
        {error && <p className="confirm-dialog__error" role="alert">{error}</p>}
        <div className="confirm-dialog__actions">
          <button type="button" ref={cancelRef} className="cf-btn cf-btn--ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={tone === 'danger' ? 'cf-btn cf-btn--danger' : 'cf-btn cf-btn--primary'} onClick={onConfirm} disabled={busy || confirmDisabled}>
            {busy && <span className="confirm-dialog__spinner" aria-hidden="true" />}
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
