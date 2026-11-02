import { ADDRESS_FIELDS } from '../lib/address'
import './ConsumerForms.css'

// The delivery address boxes (House No. … ZIP, Details), laid out in a tidy grid.
// value: { house, street, barangay, city, province, zip, details }, errors: { key: message }
export default function AddressFields({ idPrefix, value, onChange, errors = {} }) {
  function update(key) {
    return (event) => onChange({ ...value, [key]: key === 'zip' ? event.target.value.replace(/\D/g, '').slice(0, 4) : event.target.value })
  }
  return (
    <div className="cf-grid cf-grid--address">
      {ADDRESS_FIELDS.map((field) => {
        const id = `${idPrefix}-${field.key}`
        const error = errors[field.key]
        return (
          <div key={field.key} className={`cf-field cf-field--${field.key}${field.wide ? ' cf-field--wide' : ''}`}>
            <label htmlFor={id}>
              {field.label}
              {field.required ? <span className="cf-req" aria-hidden="true"> *</span> : <span className="cf-opt"> (optional)</span>}
            </label>
            <input
              id={id}
              value={value[field.key]}
              onChange={update(field.key)}
              placeholder={field.placeholder}
              autoComplete={field.autoComplete}
              inputMode={field.inputMode}
              maxLength={field.max}
              required={field.required}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            {error && <p className="cf-error" id={`${id}-error`}>{error}</p>}
          </div>
        )
      })}
    </div>
  )
}

// One labelled box (contact details etc.)
export function FormField({ id, label, error, hint, optional, children, ...inputProps }) {
  return (
    <div className="cf-field">
      <label htmlFor={id}>
        {label}
        {optional ? <span className="cf-opt"> (optional)</span> : inputProps.readOnly ? null : <span className="cf-req" aria-hidden="true"> *</span>}
      </label>
      {children || (
        <input id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} {...inputProps} />
      )}
      {hint && !error && <p className="cf-hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="cf-error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}
