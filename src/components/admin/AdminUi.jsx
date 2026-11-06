import { useEffect, useRef, useState } from 'react'
import { CalendarIcon, ChevronDown, DotsIcon } from './AdminIcons'
import { RANGES, initials } from '../../lib/adminReports'

// Building blocks shared by the admin pages (styles in Admin.css).

export function PageHead({ title, subtitle, children }) {
  return (
    <div className="admin-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="admin-head__actions">{children}</div>}
    </div>
  )
}

// Rounded white box with an optional title row
export function Panel({ title, icon: Icon, subtitle, action, className = '', children }) {
  return (
    <section className={`admin-panel ${className}`}>
      {(title || action) && (
        <div className="admin-panel__head">
          <div>
            {title && <h2>{Icon && <Icon size={18} />}{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

// Order status shown as a coloured pill. eFarm uses "Confirmed" where the Figma said "Processing".
const PILL = {
  Pending: 'orange', Confirmed: 'yellow', Ready: 'mint', OutForDelivery: 'mint', HandedOver: 'mint', Completed: 'green', Cancelled: 'red',
  Paid: 'green', Unpaid: 'yellow',
  active: 'green', pending: 'orange', rejected: 'red', suspended: 'red', deleted: 'grey',
  in: 'green', low: 'orange', out: 'red', Active: 'green', Hidden: 'grey',
}
export function Pill({ value, children }) {
  return <span className={`admin-pill admin-pill--${PILL[value] ?? 'grey'}`}>{children ?? value}</span>
}

const AVATAR_COLOURS = ['#d9f0d3', '#fdf0b5', '#e6dcf5', '#d6e6f7', '#fbdccc', '#e0f2ec']
export function Initials({ name, className = '' }) {
  const colour = AVATAR_COLOURS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_COLOURS.length]
  return <span className={`admin-initials ${className}`} style={{ background: colour }} aria-hidden="true">{initials(name)}</span>
}

// Period picker used on the Dashboard and Reports ("Sep 23, 2026 - Sep 30, 2026")
export function RangePicker({ value, onChange, label }) {
  return (
    <label className="admin-range">
      <CalendarIcon size={16} />
      <span className="sr-only">Period</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
      </select>
      <span className="admin-range__text" aria-hidden="true">{label}</span>
      <ChevronDown size={16} />
    </label>
  )
}

// Page numbers under a table
export function usePages(rows, perPage, resetKey) {
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [resetKey])
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const current = Math.min(page, pages)
  const start = (current - 1) * perPage
  return { page: current, pages, setPage, shown: rows.slice(start, start + perPage), start, total: rows.length }
}

export function Pager({ pager, noun }) {
  const { page, pages, setPage, start, shown, total } = pager
  const numbers = []
  for (let n = Math.max(1, page - 2); n <= Math.min(pages, page + 2); n++) numbers.push(n)
  return (
    <div className="admin-pager">
      <p>{total === 0 ? `No ${noun} to show` : `Showing ${start + 1} to ${start + shown.length} of ${total.toLocaleString('en-PH')} ${noun}`}</p>
      {pages > 1 && (
        <nav aria-label="Pages">
          <button type="button" onClick={() => setPage(page - 1)} disabled={page === 1} aria-label="Previous page">‹ Prev</button>
          {numbers.map((n) => (
            <button key={n} type="button" className={n === page ? 'is-on' : ''} aria-current={n === page ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
          ))}
          <button type="button" onClick={() => setPage(page + 1)} disabled={page === pages} aria-label="Next page">›</button>
        </nav>
      )}
    </div>
  )
}

// "•••" button with a small menu of actions
export function MoreMenu({ label, items }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const click = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', click)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', click)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const usable = items.filter(Boolean)
  return (
    <div className="admin-more" ref={ref}>
      <button type="button" className="admin-more__btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <DotsIcon size={18} />
      </button>
      {open && (
        <div className="admin-more__menu" role="menu">
          {usable.map((item) => (
            <button key={item.label} type="button" role="menuitem" disabled={item.disabled} className={item.danger ? 'is-danger' : undefined}
              onClick={() => { setOpen(false); item.onClick() }}>{item.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}

// "↑ 8% vs previous period" (or a plain note when there is nothing to compare with)
export function Trend({ value, note = 'vs previous period', empty = 'No data for the previous period' }) {
  if (value === null || value === undefined) return <p className="admin-trend admin-trend--none">{empty}</p>
  const up = value >= 0
  return (
    <p className={`admin-trend ${up ? 'admin-trend--up' : 'admin-trend--down'}`}>
      <strong>{up ? '↑' : '↓'} {Math.abs(value)}%</strong> {note}
    </p>
  )
}

export function StatCard({ tone, icon: Icon, label, value, children }) {
  return (
    <div className={`admin-stat admin-stat--${tone}`}>
      <span className="admin-stat__icon"><Icon size={28} /></span>
      <div>
        <p className="admin-stat__label">{label}</p>
        <p className="admin-stat__value">{value}</p>
        {children}
      </div>
    </div>
  )
}

// ---------- Charts (plain SVG, no extra library) ----------

function niceMax(value) {
  if (value <= 0) return 100
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power * 4 >= value) * power
  return step * 4
}

// Line chart with a soft green area, like the Figma "Sales Overview" and "Sales Trend"
export function LineChart({ points, height = 220, money = true, title }) {
  const width = 640
  const pad = { top: 12, right: 28, bottom: 30, left: 58 }
  const max = niceMax(Math.max(...points.map((p) => p.value), 0))
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const x = (i) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW)
  const y = (v) => pad.top + innerH - (v / max) * innerH
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const area = `${line} L${x(points.length - 1).toFixed(1)},${pad.top + innerH} L${x(0).toFixed(1)},${pad.top + innerH} Z`
  const every = Math.ceil(points.length / 8)
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i)
  const fmt = (v) => (money ? `₱${v.toLocaleString('en-PH')}` : v.toLocaleString('en-PH'))
  return (
    <svg className="admin-line" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`${title}: ${points.map((p) => `${p.label} ${fmt(p.value)}`).join(', ')}`}>
      <defs>
        <linearGradient id="admin-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3f8f3a" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#3f8f3a" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="#e4e8df" />
          <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" className="admin-line__tick">{t.toLocaleString('en-PH')}</text>
        </g>
      ))}
      <path d={area} fill="url(#admin-area)" />
      <path d={line} fill="none" stroke="#3f8f3a" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={p.key}>
          {points.length <= 31 && <circle cx={x(i)} cy={y(p.value)} r="3.5" fill="#3f8f3a"><title>{`${p.label}: ${fmt(p.value)}`}</title></circle>}
          {((i % every === 0 && points.length - 1 - i >= every / 2) || i === points.length - 1) && (
            <text x={x(i)} y={height - 8} textAnchor="middle" className="admin-line__tick">{p.label}</text>
          )}
        </g>
      ))}
    </svg>
  )
}

// Donut chart; parts = [{ label, value, colour }]
export function Donut({ parts, centre, caption, size = 180 }) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  const r = 70
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <svg className="admin-donut" width={size} height={size} viewBox="0 0 180 180" role="img"
      aria-label={`${caption}: ${parts.map((p) => `${p.label} ${p.value}`).join(', ')}`}>
      <circle cx="90" cy="90" r={r} fill="none" stroke="#eef0ea" strokeWidth="26" />
      {total > 0 && parts.map((p) => {
        const length = (p.value / total) * c
        const el = (
          <circle key={p.label} cx="90" cy="90" r={r} fill="none" stroke={p.colour} strokeWidth="26"
            strokeDasharray={`${length} ${c - length}`} strokeDashoffset={-offset} transform="rotate(-90 90 90)" />
        )
        offset += length
        return el
      })}
      <text x="90" y="88" textAnchor="middle" className="admin-donut__big">{centre}</text>
      <text x="90" y="110" textAnchor="middle" className="admin-donut__small">{caption}</text>
    </svg>
  )
}

export function pct(part, whole) {
  return whole ? Math.round((part / whole) * 100) : 0
}
