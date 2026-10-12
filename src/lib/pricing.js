// Price helpers used by the Products page, the Ugly Produce section and the Pricing Advisor.
// All math is simple and explainable on purpose (Delimitation 3: no AI-based predictions).

// Final price after the Ugly Produce discount, rounded to centavos.
// Example: 90 with 25% off -> 67.50
export function discountedPrice(price, discountPercent) {
  const final = price * (1 - (discountPercent || 0) / 100)
  return Math.round(final * 100) / 100
}

// Shows a number as Philippine pesos, e.g. 1234.5 -> "₱1,234.50"
export function peso(amount) {
  return '₱' + Number(amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// The factors are the group's documented assumptions, not market facts.
export const DEMAND_FACTOR = { Low: 0.95, Medium: 1.0, High: 1.05 }
export const SUPPLY_FACTOR = { Low: 1.05, Medium: 1.0, High: 0.95 }

// Predictive Pricing Advisor (rule-based):
// suggested price = latest market average x demand factor x supply factor
export function suggestPrice(latestAverage, demand, supply) {
  const d = DEMAND_FACTOR[demand] ?? 1
  const s = SUPPLY_FACTOR[supply] ?? 1
  const suggested = Math.round(latestAverage * d * s * 100) / 100
  return { suggested, demandFactor: d, supplyFactor: s }
}
