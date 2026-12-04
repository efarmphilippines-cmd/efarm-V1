import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Predictive Pricing Advisor (needs supabase/21_price_forecasting.sql + the 21b data files).
//
// Data: REAL farmgate prices published by the Philippine Statistics Authority (PSA, OpenSTAT),
// monthly, PHP per kg, 2016–2026 for palay and corn, 2024–2026 for mungbean and peanut.
// Forecasts: made by the models in ml/ (trained and tested on that data); this file only READS
// them. The website never invents a price: if there is no forecast, it says so.

export const PSA_SOURCE = {
  name: 'Philippine Statistics Authority (PSA), OpenSTAT',
  what: 'Farmgate prices (price paid to farmers at the farm)',
  terms: 'https://openstat.psa.gov.ph/Terms',
}

// The location and variety shown first (eFarm farmers are in San Fabian, Pangasinan)
export const PREFERRED_LOCATIONS = ['Pangasinan', 'Region I (Ilocos Region)', 'Philippines']
export const MAIN_VARIETY = {
  palay: 'Other variety, dry (14% moisture)',
  mais: 'Yellow corngrain, matured',
  monggo: 'Green, labo',
  mani: 'With shell, dry',
}

export const METHOD_LABEL = {
  blend_naive_ridge: 'Ridge regression combined with last month’s price',
  ridge_regression: 'Ridge regression',
  gradient_boosting: 'Gradient boosting regression',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// '2026-10-01' -> 'Oct 2026'
export function monthLabel(iso) {
  return iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : ''
}

let categoryCache = null
async function categoryIdFor(slug) {
  if (!categoryCache) {
    categoryCache = supabase.from('categories').select('category_id, slug').then(({ data, error }) => {
      if (error) throw error
      return Object.fromEntries(data.map((c) => [c.slug, c.category_id]))
    })
  }
  const map = await categoryCache.catch((error) => { categoryCache = null; throw error })
  return map[slug] ?? null
}

// Every PSA series (location + variety) for one crop, with its latest price
export async function fetchSeriesList({ slug, categoryId }) {
  const id = categoryId ?? (await categoryIdFor(slug))
  if (!id) return []
  const { data, error } = await supabase
    .from('price_series_latest')
    .select('series_id, category_id, category_name, variety, location, location_level, region, unit, price_type, source_code, latest_month, latest_price, latest_is_preliminary, months_of_data, first_month, has_forecast')
    .eq('category_id', id)
  if (error) throw error
  return (data || []).filter((s) => s.latest_month).map((s) => ({ ...s, latest_price: Number(s.latest_price), months_of_data: Number(s.months_of_data) }))
}

// The model used for a crop (its method and its REAL test results)
export async function fetchModel(categoryId) {
  const { data, error } = await supabase
    .from('price_models')
    .select('model_id, category_id, method, status, trained_on, data_until, training_examples, test_window, test_results, improvement_pct, significant, range_factors, description')
    .eq('category_id', categoryId)
    .order('model_id', { ascending: false })
    .limit(1)
  if (error) throw error
  return data?.[0] ?? null
}

// Price history (oldest first) + the forecasts of the crop's ACTIVE model for one series
export async function fetchSeriesDetail(series, model) {
  const [hist, fc] = await Promise.all([
    supabase.from('historical_prices').select('period_month, price, is_preliminary').eq('series_id', series.series_id)
      .order('period_month', { ascending: true }),
    model && model.status === 'active'
      ? supabase.from('price_forecasts').select('target_month, horizon, last_price, predicted_price, low_price, high_price, origin_month')
        .eq('series_id', series.series_id).eq('model_id', model.model_id).order('target_month', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ])
  if (hist.error) throw hist.error
  if (fc.error) throw fc.error
  return {
    history: (hist.data || []).map((h) => ({ month: h.period_month, price: Number(h.price), preliminary: h.is_preliminary })),
    forecasts: (fc.data || []).map((f) => ({ ...f, predicted_price: Number(f.predicted_price), low_price: Number(f.low_price), high_price: Number(f.high_price), last_price: Number(f.last_price) })),
  }
}

// Total number of PSA price records stored (for the "based on N records" line)
export async function fetchRecordCount() {
  const { count, error } = await supabase.from('historical_prices').select('series_id', { count: 'exact', head: true })
  if (error) throw error
  return count ?? 0
}

// Pick the series to show first: the preferred location (farmer's province, else Pangasinan,
// Region I, Philippines), the crop's main variety, then the one with a forecast and the most data.
export function pickSeries(list, slug, preferred = null) {
  if (!list.length) return null
  const order = [preferred, ...PREFERRED_LOCATIONS].filter(Boolean)
  const score = (s) => {
    const loc = order.indexOf(s.location)
    return [
      loc === -1 ? 99 : loc,
      s.variety === MAIN_VARIETY[slug] ? 0 : 1,
      s.has_forecast ? 0 : 1,
      -s.months_of_data,
    ]
  }
  return [...list].sort((a, b) => {
    const x = score(a), y = score(b)
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]
    return 0
  })[0]
}

// Tested accuracy over the 3 horizons (1, 2 and 3 months ahead), as stored with the model.
// The method was chosen on this average, so the page shows the same number (not the best horizon).
export function accuracyFor(model) {
  const r = model?.test_results
  if (!r?.h1 || !r?.average_mae) return null
  const hs = [r.h1, r.h2, r.h3].filter(Boolean)
  const avg = (f) => Math.round((hs.reduce((t, h) => t + f(h), 0) / hs.length) * 100) / 100
  return {
    mae: r.average_mae[model.method] ?? avg((h) => h.model.MAE),
    mape: avg((h) => h.model.MAPE),
    baselineMae: r.average_mae.naive_last_price ?? avg((h) => h.last_month_price.MAE),
    window: model.test_window,
  }
}

// '[2025-11-01,2026-10-01]' -> 'Nov 2025 – Oct 2026'
export function windowLabel(range) {
  const m = String(range || '').match(/(\d{4}-\d{2}-\d{2}).*?(\d{4}-\d{2}-\d{2})/)
  return m ? `${monthLabel(m[1])} – ${monthLabel(m[2])}` : ''
}

// Loads everything the advisor needs for one crop (and re-loads when the crop changes)
export function useCropAdvisor(slug, categoryId = null) {
  const [state, setState] = useState({ status: 'loading', series: [], model: null })
  useEffect(() => {
    if (!slug && !categoryId) return undefined
    let live = true
    setState({ status: 'loading', series: [], model: null })
    ;(async () => {
      const series = await fetchSeriesList({ slug, categoryId })
      const model = series.length ? await fetchModel(series[0].category_id) : null
      if (live) setState({ status: 'ready', series, model })
    })().catch(() => live && setState({ status: 'error', series: [], model: null }))
    return () => { live = false }
  }, [slug, categoryId])
  return state
}

export function useSeriesDetail(series, model) {
  const [detail, setDetail] = useState({ status: 'idle', history: [], forecasts: [] })
  const id = series?.series_id
  const modelKey = model ? `${model.model_id}-${model.status}` : 'none'
  useEffect(() => {
    if (!id) return undefined
    let live = true
    setDetail({ status: 'loading', history: [], forecasts: [] })
    fetchSeriesDetail({ series_id: id }, model)
      .then((d) => live && setDetail({ status: 'ready', ...d }))
      .catch(() => live && setDetail({ status: 'error', history: [], forecasts: [] }))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, modelKey])
  return detail
}
