import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAdminData } from '../components/admin/AdminLayout'
import { PageHead, Panel, RangePicker, Trend, StatCard, LineChart, Donut, Pill, pct } from '../components/admin/AdminUi'
import { PesoIcon, CartIcon, TrendIcon, ChartIcon, DownloadIcon, PrintIcon, LeafIcon, TractorIcon, UserIcon } from '../components/admin/AdminIcons'
import {
  buildReport, rangeDates, rangeLabel, change, salesSeries, inRange, quantityText,
  toCsv, downloadText, LOW_STOCK, CATEGORY_LABELS,
} from '../lib/adminReports'
import { formatDateTime } from '../lib/orders'
import { peso } from '../lib/pricing'
import { STATUS_COLOURS } from './AdminDashboard'

// Reports (admins only; Figma: efarm_reports_dashboard_new 1): system monitoring.
// Every number is counted from the database for the chosen period.
// Sales = Completed orders only. Payments are as recorded by farmers/admins (eFarm does not connect to GCash or banks).
const TABS = [
  { value: 'sales', label: 'Sales Report', icon: PesoIcon },
  { value: 'orders', label: 'Orders Report', icon: CartIcon },
  { value: 'products', label: 'Products Report', icon: LeafIcon },
  { value: 'farmers', label: 'Farmers Report', icon: TractorIcon },
  { value: 'users', label: 'Users Report', icon: UserIcon },
]
const CROP_COLOURS = ['#3f8f3a', '#f2c94c', '#a0673a', '#e8833a'] // Palay, Monggo, Mani, Mais

export default function AdminReports() {
  const { data } = useAdminData()
  const [params] = useSearchParams()
  const [tab, setTab] = useState(TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'sales')
  const [range, setRange] = useState('30days')
  const dates = rangeDates(range)
  const report = buildReport(data, dates.from, dates.to)
  const previous = buildReport(data, dates.prevFrom, dates.prevTo)
  const series = salesSeries(data.orders, dates.from, dates.to)
  const average = report.completedCount ? report.sales / report.completedCount : 0
  const prevAverage = previous.completedCount ? previous.sales / previous.completedCount : 0
  const best = series.reduce((b, p) => (p.value > b.value ? p : b), { value: 0 })
  const crops = report.byCategory.map((c, i) => ({ ...c, label: c.name, value: c.amount, colour: CROP_COLOURS[i % CROP_COLOURS.length] }))
  const topCrop = [...crops].sort((a, b) => b.amount - a.amount)[0]
  const growth = change(report.sales, previous.sales)
  const monthly = series.length > 0 && series[0].key.length === 7

  function exportCsv() {
    const rows = [
      ['Period', `${rangeLabel(dates)}`],
      ['Orders placed', report.orderCount],
      ['Completed orders', report.completedCount],
      ['Cancelled orders', report.cancelledCount],
      ['Sales from completed orders (PHP)', report.sales.toFixed(2)],
      ['Average completed order (PHP)', average.toFixed(2)],
      ['Unpaid amount, not cancelled (PHP)', report.unpaidOpen.toFixed(2)],
      [],
      ['Sales per day / month', 'Amount (PHP)'],
      ...series.map((p) => [p.key, p.value.toFixed(2)]),
      [],
      ['Orders by status', 'Count', 'Amount (PHP)'],
      ...report.byStatus.map((s) => [s.status, s.count, s.amount.toFixed(2)]),
      [],
      ['Sales by crop (completed orders)', 'Quantity', 'Amount (PHP)'],
      ...report.byCategory.map((c) => [c.name, quantityText(c.quantity), c.amount.toFixed(2)]),
      [],
      ['Sales by farm (completed orders)', 'Orders', 'Amount (PHP)'],
      ...report.byFarm.map((f) => [f.name, f.orders, f.amount.toFixed(2)]),
      [],
      ['Payment method (not cancelled)', 'Orders', 'Marked paid', 'Paid amount (PHP)'],
      ...report.byPayment.map((p) => [p.label, p.count, p.paidCount, p.paidAmount.toFixed(2)]),
      [],
      ['New accounts', 'Count'],
      ['Buyers', report.newBuyers],
      ['Farmers', report.newFarmers],
      [],
      [`Low stock now (${LOW_STOCK} or fewer)`, 'Farm', 'Stock'],
      ...report.lowStock.map((p) => [p.product_name, p.farm, `${p.stock} ${p.unit}`]),
    ]
    downloadText(`efarm-report-${dates.from}-to-${dates.to}.csv`, toCsv(['eFarm report', `Made ${formatDateTime(new Date())}`], rows))
  }

  return (
    <div className="admin-page admin-reports">
      <PageHead title="Reports" subtitle="View and analyze sales, orders, products, farmers, and users performance.">
        <RangePicker value={range} onChange={setRange} label={rangeLabel(dates)} />
      </PageHead>
      <p className="print-only">eFarm report · {rangeLabel(dates)} · printed {formatDateTime(new Date())}</p>

      <div className="admin-report-tabs no-print" role="tablist" aria-label="Report type">
        {TABS.map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value}
            className={tab === value ? 'admin-report-tab is-on' : 'admin-report-tab'} onClick={() => setTab(value)}>
            <Icon size={18} /> {label}
          </button>
        ))}
        <button type="button" className="admin-report-tab admin-report-tab--export" onClick={exportCsv}>
          <DownloadIcon size={18} /> Export Report
        </button>
      </div>

      {tab === 'sales' && (
        <>
          <div className="admin-stats admin-stats--three">
            <StatCard tone="yellow" icon={PesoIcon} label="Total Sales" value={peso(report.sales)}><Trend value={growth} /></StatCard>
            <StatCard tone="green" icon={CartIcon} label="Total Orders" value={report.orderCount.toLocaleString('en-PH')}><Trend value={change(report.orderCount, previous.orderCount)} /></StatCard>
            <StatCard tone="mint" icon={TrendIcon} label="Average Order Value" value={peso(average)}><Trend value={change(average, prevAverage)} /></StatCard>
          </div>

          <div className="admin-grid admin-grid--wide-left">
            <Panel title="Sales Trend" icon={ChartIcon} subtitle={`${monthly ? 'Monthly' : 'Daily'} sales (completed & paid orders) for the selected period`}
              action={<span className="admin-chip">{monthly ? 'Monthly' : 'Daily'}</span>}>
              <LineChart points={series} height={260} title="Sales trend" />
            </Panel>
            <Panel title="Sales by Category" icon={LeafIcon} subtitle="Distribution of total sales">
              <div className="admin-status">
                <Donut parts={crops} centre={peso(report.sales).replace('.00', '')} caption="Total Sales" />
                <ul className="admin-legend">
                  {crops.map((c) => (
                    <li key={c.name}>
                      <span className="admin-legend__dot" style={{ background: c.colour }} />
                      <span className="admin-legend__name">{c.name}</span>
                      <span className="admin-legend__pct">{pct(c.amount, report.sales)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="admin-callout">
                {report.sales > 0 ? (
                  <><span>Top category</span><strong>{CATEGORY_LABELS[data.categories.find((c) => c.category_name === topCrop.name)?.slug] ?? topCrop.name} • {peso(topCrop.amount)}</strong><em>{pct(topCrop.amount, report.sales)}%</em></>
                ) : <span>No completed sales in this period yet.</span>}
              </div>
            </Panel>
          </div>

          <div className="admin-grid admin-grid--half">
            <Panel title="Report Summary" subtitle="Counted from completed & paid orders, by completion date.">
              <dl className="admin-facts">
                <div><dt>Best sales {monthly ? 'month' : 'day'}</dt><dd>{best.value > 0 ? `${best.label} • ${peso(best.value)}` : '—'}</dd></div>
                <div><dt>Growth</dt><dd className={growth === null ? '' : growth >= 0 ? 'is-up' : 'is-down'}>{growth === null ? 'No sales in the previous period' : `${growth >= 0 ? '+' : ''}${growth}%`}</dd></div>
                <div><dt>Completed orders</dt><dd>{report.completedCount}</dd></div>
                <div><dt>Still unpaid (not cancelled)</dt><dd>{peso(report.unpaidOpen)}</dd></div>
              </dl>
            </Panel>
            <Panel title="Quick Export" subtitle="Download the current report for sharing or offline review." className="no-print">
              <div className="admin-export">
                <button type="button" className="admin-btn admin-btn--green" onClick={() => window.print()}><PrintIcon size={16} /> Export PDF</button>
                <button type="button" className="admin-btn admin-btn--outline" onClick={exportCsv}><DownloadIcon size={16} /> Export CSV</button>
              </div>
              <p className="admin-note">Export PDF opens the print window. Choose “Save as PDF” as the printer.</p>
            </Panel>
          </div>
        </>
      )}

      {tab === 'orders' && (
        <div className="admin-grid admin-grid--half">
          <Panel title="Orders by status" icon={CartIcon}>
            <div className="admin-status">
              <Donut parts={report.byStatus.map((s) => ({ label: s.status, value: s.count, colour: STATUS_COLOURS[s.status] }))} centre={String(report.orderCount)} caption="Orders" />
              <table className="admin-table admin-table--compact">
                <thead><tr><th>Status</th><th>Orders</th><th>Amount</th></tr></thead>
                <tbody>{report.byStatus.map((s) => <tr key={s.status}><td><Pill value={s.status} /></td><td>{s.count}</td><td>{peso(s.amount)}</td></tr>)}</tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Payments recorded" icon={PesoIcon} subtitle="Cancelled orders are left out. “Paid” means the farmer (or an admin) marked it paid.">
            <table className="admin-table">
              <thead><tr><th>Method</th><th>Orders</th><th>Marked paid</th><th>Paid amount</th></tr></thead>
              <tbody>{report.byPayment.map((p) => <tr key={p.method}><td>{p.label}</td><td>{p.count}</td><td>{p.paidCount}</td><td>{peso(p.paidAmount)}</td></tr>)}</tbody>
            </table>
            <h3 className="admin-subhead">Orders per month</h3>
            {report.byMonth.length === 0 ? <p className="admin-empty">No orders in this period.</p> : (
              <ul className="admin-bars">
                {report.byMonth.map((m) => (
                  <li key={m.month}>
                    <span>{new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</span>
                    <span className="admin-bar"><span style={{ width: `${pct(m.count, Math.max(...report.byMonth.map((x) => x.count)))}%` }} /></span>
                    <strong>{m.count}</strong>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      {tab === 'products' && (
        <div className="admin-grid admin-grid--half">
          <Panel title="Sales by crop" icon={LeafIcon} subtitle="Completed & paid orders only.">
            <table className="admin-table">
              <thead><tr><th>Crop</th><th>Quantity sold</th><th>Amount</th><th>Share</th></tr></thead>
              <tbody>{report.byCategory.map((c) => <tr key={c.name}><td>{c.name}</td><td>{quantityText(c.quantity)}</td><td>{peso(c.amount)}</td><td>{pct(c.amount, report.sales)}%</td></tr>)}</tbody>
            </table>
          </Panel>
          <Panel title={`Low stock now (${LOW_STOCK} or fewer left)`} icon={ChartIcon}
            subtitle={`Active listings now: ${report.listings.active} · hidden: ${report.listings.hidden} · sold out: ${report.listings.soldOut}`}>
            {report.lowStock.length === 0 ? <p className="admin-empty">No active listing is low on stock.</p> : (
              <table className="admin-table">
                <thead><tr><th>Product</th><th>Farm</th><th>Stock</th></tr></thead>
                <tbody>{report.lowStock.map((p) => <tr key={p.product_id}><td>{p.product_name}</td><td>{p.farm}</td><td>{p.stock === 0 ? <Pill value="out">Sold out</Pill> : `${p.stock} ${p.unit}`}</td></tr>)}</tbody>
              </table>
            )}
          </Panel>
        </div>
      )}

      {tab === 'farmers' && (
        <Panel title="Sales by farm" icon={TractorIcon} subtitle="Completed & paid orders in this period, highest sales first.">
          {report.byFarm.length === 0 ? <p className="admin-empty">No completed orders in this period.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>#</th><th>Farm</th><th>Completed orders</th><th>Amount</th><th>Share of sales</th></tr></thead>
                <tbody>{report.byFarm.map((f, i) => <tr key={f.farmer_id}><td>{i + 1}</td><td>{f.name}</td><td>{f.orders}</td><td>{peso(f.amount)}</td><td>{pct(f.amount, report.sales)}%</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <p className="admin-note">New farmer accounts in this period: {report.newFarmers}.</p>
        </Panel>
      )}

      {tab === 'users' && (
        <div className="admin-grid admin-grid--half">
          <Panel title="New accounts" icon={UserIcon} subtitle="Accounts created in this period.">
            <dl className="admin-facts">
              <div><dt>New buyers</dt><dd>{report.newBuyers}</dd></div>
              <div><dt>New farmers</dt><dd>{report.newFarmers}</dd></div>
              <div><dt>All buyers now</dt><dd>{data.profiles.filter((p) => p.user_role === 'buyer').length}</dd></div>
              <div><dt>All approved farmers now</dt><dd>{data.profiles.filter((p) => p.user_role === 'farmer' && p.account_status === 'active').length}</dd></div>
            </dl>
          </Panel>
          <Panel title="Most active buyers" icon={CartIcon} subtitle="By number of orders placed in this period.">
            <TopBuyers data={data} from={dates.from} to={dates.to} />
          </Panel>
        </div>
      )}
    </div>
  )
}

function TopBuyers({ data, from, to }) {
  const counts = {}
  for (const o of data.orders) {
    if (!inRange(o.order_date, from, to)) continue
    const row = counts[o.buyer_id] ?? (counts[o.buyer_id] = { id: o.buyer_id, orders: 0, spent: 0 })
    row.orders += 1
    if (o.order_status === 'Completed' && o.payment_status === 'Paid') row.spent += Number(o.total_amount)
  }
  const rows = Object.values(counts).sort((a, b) => b.orders - a.orders || b.spent - a.spent).slice(0, 5)
  if (rows.length === 0) return <p className="admin-empty">No orders in this period.</p>
  return (
    <table className="admin-table">
      <thead><tr><th>Buyer</th><th>Orders</th><th>Spent (completed)</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id}><td>{data.people[r.id]?.full_name ?? 'Buyer'}</td><td>{r.orders}</td><td>{peso(r.spent)}</td></tr>)}</tbody>
    </table>
  )
}
