import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { supabase } from '../lib/supabase'
import { fetchCategories, UNITS } from '../lib/products'
import { fetchMarketPrices, LEVELS, todayISO, suggestionFrom } from '../lib/marketPrices'
import { formatDate } from '../lib/orders'
import { peso } from '../lib/pricing'
import './Dashboard.css'
import './FarmerProducts.css'

// Market Prices (admins only; decision D6). Every price needs a SOURCE so nobody mistakes
// it for verified data. Records marked "demo" are shown with a "Demo market data" label.
// The database also allows only admins to add, change or delete these records.
const EMPTY = {
  category_id: '',
  market_average_price: '',
  unit: 'kg',
  location: 'San Fabian, Pangasinan',
  date_recorded: todayISO(),
  demand_level: 'Medium',
  supply_level: 'Medium',
  source: '',
  is_demo: false,
}

function checkForm(form) {
  const errors = {}
  if (!form.category_id) errors.category_id = 'Choose the crop.'
  const price = Number(form.market_average_price)
  if (form.market_average_price === '' || !Number.isFinite(price) || price <= 0) errors.market_average_price = 'Enter a price greater than 0.'
  else if (!/^\d+(\.\d{1,2})?$/.test(String(form.market_average_price).trim())) errors.market_average_price = 'Use up to 2 decimal places.'
  else if (price > 100000) errors.market_average_price = 'That price looks too high. Please check it.'
  if (!form.date_recorded) errors.date_recorded = 'Choose the date.'
  else if (form.date_recorded > todayISO()) errors.date_recorded = 'The date cannot be in the future.'
  if (form.location.trim().length < 3) errors.location = 'Enter where the price was observed.'
  if (form.source.trim().length < 3) errors.source = 'Enter where this price came from (for example, the agency, market or survey and its date).'
  else if (form.source.trim().length > 200) errors.source = 'Keep the source under 200 characters.'
  return errors
}

export default function AdminMarketPrices() {
  const [categories, setCategories] = useState([])
  const [rows, setRows] = useState([])
  const [state, setState] = useState('loading')
  const [form, setForm] = useState(EMPTY)
  const [editingId, setEditingId] = useState(null)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('all')

  const load = useCallback(async () => {
    try {
      const [cats, prices] = await Promise.all([fetchCategories(), fetchMarketPrices()])
      setCategories(cats)
      setRows(prices)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  function update(field) {
    return (event) => {
      const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value
      setForm((current) => ({ ...current, [field]: value }))
    }
  }

  function startEdit(row) {
    setEditingId(row.market_price_id)
    setForm({
      category_id: String(row.category_id),
      market_average_price: String(row.market_average_price),
      unit: row.unit,
      location: row.location,
      date_recorded: row.date_recorded,
      demand_level: row.demand_level,
      supply_level: row.supply_level,
      source: row.source,
      is_demo: row.is_demo,
    })
    setErrors({})
    setNotice(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function cancelEdit() {
    setEditingId(null)
    setForm(EMPTY)
    setErrors({})
  }

  async function handleSave(event) {
    event.preventDefault()
    const found = checkForm(form)
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length > 0) return
    const row = {
      category_id: Number(form.category_id),
      market_average_price: Number(form.market_average_price),
      unit: form.unit,
      location: form.location.trim(),
      date_recorded: form.date_recorded,
      demand_level: form.demand_level,
      supply_level: form.supply_level,
      source: form.source.trim(),
      is_demo: form.is_demo,
    }
    setBusy(true)
    const { error } = editingId
      ? await supabase.from('market_prices').update(row).eq('market_price_id', editingId)
      : await supabase.from('market_prices').insert(row)
    setBusy(false)
    if (error) {
      setNotice({ type: 'error', text: `Could not save: ${error.message}` })
      return
    }
    setNotice({ type: 'ok', text: editingId ? 'The market price was updated.' : 'The market price was added.' })
    setEditingId(null)
    setForm({ ...EMPTY, category_id: form.category_id, source: form.source, location: form.location, is_demo: form.is_demo })
    load()
  }

  async function handleDelete(row) {
    if (!window.confirm(`Delete the ${row.categories?.category_name} price of ${formatDate(row.date_recorded)}?`)) return
    const { error } = await supabase.from('market_prices').delete().eq('market_price_id', row.market_price_id)
    if (error) setNotice({ type: 'error', text: `Could not delete: ${error.message}` })
    else {
      setNotice({ type: 'ok', text: 'The market price was deleted.' })
      load()
    }
  }

  if (state === 'loading') return <p className="page-message">Loading market prices…</p>
  if (state === 'error') return <p className="page-message">Market prices could not be loaded. Please refresh the page.</p>

  const shown = [...rows].reverse().filter((r) => filter === 'all' || String(r.category_id) === filter)
  const preview = form.market_average_price && Number(form.market_average_price) > 0
    ? suggestionFrom({ market_average_price: Number(form.market_average_price), demand_level: form.demand_level, supply_level: form.supply_level })
    : null

  return (
    <section className="dash container">
      <div className="dash-card__head">
        <div>
          <h1 className="dash__title">Market Prices</h1>
          <p className="dash__hello">These prices feed the Predictive Pricing Advisor. Always write where each price came from.</p>
        </div>
        <Link to="/admin" className="btn btn--white btn--small">← Admin Dashboard</Link>
      </div>

      {notice && <p className={`dash-notice dash-notice--${notice.type}`} role="status">{notice.text}</p>}

      <form className="dash-card product-form" onSubmit={handleSave} noValidate>
        <h2>{editingId ? 'Edit market price' : 'Add a market price'}</h2>
        <div className="product-form__row">
          <Field id="mp-crop" label="Crop" error={errors.category_id}>
            <select id="mp-crop" value={form.category_id} onChange={update('category_id')}>
              <option value="">Choose…</option>
              {categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.category_name}</option>)}
            </select>
          </Field>
          <Field id="mp-price" label="Market average price (₱)" error={errors.market_average_price}>
            <input id="mp-price" inputMode="decimal" value={form.market_average_price} onChange={update('market_average_price')} placeholder="48.00" />
          </Field>
          <Field id="mp-unit" label="Per">
            <select id="mp-unit" value={form.unit} onChange={update('unit')}>
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          <Field id="mp-date" label="Date recorded" error={errors.date_recorded}>
            <input id="mp-date" type="date" max={todayISO()} value={form.date_recorded} onChange={update('date_recorded')} />
          </Field>
        </div>
        <div className="product-form__row">
          <Field id="mp-demand" label="Demand level">
            <select id="mp-demand" value={form.demand_level} onChange={update('demand_level')}>
              {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </Field>
          <Field id="mp-supply" label="Supply level">
            <select id="mp-supply" value={form.supply_level} onChange={update('supply_level')}>
              {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </Field>
          <Field id="mp-location" label="Location" error={errors.location}>
            <input id="mp-location" value={form.location} onChange={update('location')} />
          </Field>
        </div>
        <Field id="mp-source" label="Source (required)" error={errors.source}>
          <input id="mp-source" value={form.source} onChange={update('source')} maxLength={200}
            placeholder="e.g. Survey of 3 rice traders, San Fabian public market, 13 Oct 2026" />
        </Field>
        <label className="product-form__active">
          <input type="checkbox" checked={form.is_demo} onChange={update('is_demo')} />
          This is demo / practice data (it will be labeled “Demo market data” on the website)
        </label>
        {preview && (
          <p className="dash-help">
            Suggested price buyers and farmers will see: {peso(form.market_average_price)} × {preview.demandFactor} (demand) × {preview.supplyFactor} (supply) = <strong>{peso(preview.suggested)}</strong> per {form.unit}
          </p>
        )}
        <div className="dash-form__actions">
          <button type="submit" className="btn btn--green" disabled={busy}>{busy ? 'Saving…' : editingId ? 'Save changes' : 'Add price'}</button>
          {editingId && <button type="button" className="btn btn--white" onClick={cancelEdit}>Cancel</button>}
        </div>
      </form>

      <div className="dash-card">
        <div className="dash-card__head">
          <h2>Recorded prices ({rows.length})</h2>
          <label className="dash-filter">
            Show
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All crops</option>
              {categories.map((c) => <option key={c.category_id} value={String(c.category_id)}>{c.category_name}</option>)}
            </select>
          </label>
        </div>
        {shown.length === 0 ? (
          <p className="dash-empty">No market prices yet. Add the first one above.</p>
        ) : (
          <div className="dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr><th>Date</th><th>Crop</th><th>Average</th><th>Demand</th><th>Supply</th><th>Source</th><th>Action</th></tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.market_price_id}>
                    <td>{formatDate(row.date_recorded)}</td>
                    <td>{row.categories?.category_name}{row.is_demo && <span className="tag-ugly">Demo</span>}</td>
                    <td>{peso(row.market_average_price)} / {row.unit}</td>
                    <td>{row.demand_level}</td>
                    <td>{row.supply_level}</td>
                    <td className="source-cell" title={row.source}>{row.source}</td>
                    <td className="dash-actions">
                      <button type="button" className="btn btn--green btn--small" onClick={() => startEdit(row)}>Edit</button>
                      <button type="button" className="btn btn--white btn--small" onClick={() => handleDelete(row)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}

function Field({ id, label, error, children }) {
  return (
    <div className="dash-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p className="dash-field__error">{error}</p>}
    </div>
  )
}
