import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { peso } from '../lib/pricing'
import { useCropAdvisor, useSeriesDetail, pickSeries, monthLabel, PSA_SOURCE } from '../lib/priceForecasts'

// Product form › Pricing Advisor line (farmers, and admins posting for a farmer).
// Uses the PSA farmgate prices for the farmer's province when PSA has it (else Pangasinan,
// Region I, Philippines). Suggests the model's estimate for next month; for a crop whose model
// did not pass testing (mung beans) it shows the latest PSA price instead and says so.
// onAdvice(price | null) tells the form what was suggested, so it can be saved as products.suggested_price.
export default function PriceAdvisorHint({ categoryId, slug, unit, ownerId, onUse, onAdvice }) {
  const [province, setProvince] = useState(null)
  useEffect(() => {
    if (!ownerId) return undefined
    let live = true
    supabase.from('profiles').select('farm_province').eq('user_id', ownerId).maybeSingle()
      .then(({ data }) => live && setProvince(data?.farm_province?.trim() || null), () => {})
    return () => { live = false }
  }, [ownerId])

  const advisor = useCropAdvisor(slug, categoryId)
  const series = pickSeries(advisor.series, slug, province)
  const detail = useSeriesDetail(series, advisor.model)
  const next = detail.forecasts[0]
  const value = next ? next.predicted_price : series ? series.latest_price : null
  const perKg = unit === 'kg'

  useEffect(() => { onAdvice?.(perKg && detail.status === 'ready' ? value : null) }, [value, perKg, detail.status, onAdvice])

  if (advisor.status === 'loading' || (series && detail.status !== 'ready' && detail.status !== 'error')) {
    return <div className="advisor-hint" role="status"><p className="dash-help">Pricing Advisor: loading PSA prices…</p></div>
  }
  if (advisor.status === 'error' || !series) {
    return <div className="advisor-hint" role="status"><p className="dash-help">Pricing Advisor: no PSA prices are available for this crop right now. You can still set your own price.</p></div>
  }
  if (!perKg) {
    return (
      <div className="advisor-hint" role="status">
        <p className="dash-help">Pricing Advisor: PSA prices are per kg. Choose “kg” above to compare, or set your own price per {unit}.</p>
      </div>
    )
  }
  const where = `${series.location}, ${series.variety.toLowerCase()}`
  return (
    <div className="advisor-hint" role="status">
      <p>
        <strong>Pricing Advisor:</strong>{' '}
        {next ? (
          <>estimated farmgate price for {monthLabel(next.target_month)}: <strong>{peso(next.predicted_price)}</strong> per kg
            {' '}<span className="dash-help">(likely {peso(next.low_price)}–{peso(next.high_price)}; latest PSA price {peso(series.latest_price)} in {monthLabel(series.latest_month)})</span></>
        ) : (
          <>latest PSA farmgate price: <strong>{peso(series.latest_price)}</strong> per kg in {monthLabel(series.latest_month)}
            {' '}<span className="dash-help">(no estimate for this crop yet: in testing it was not more accurate than the latest price)</span></>
        )}
      </p>
      <p className="dash-help">
        {where} · Source: {PSA_SOURCE.name}. An estimate from past prices, not a guaranteed price. Farmgate is the price paid at the farm,
        so add your own costs (drying, packing, delivery) if they apply.
      </p>
      <button type="button" className="btn btn--white btn--small" onClick={() => onUse(value)}>
        Use {peso(value)}
      </button>
    </div>
  )
}
