// DEMO PRODUCT DATA for the Products page.
// These are sample listings so the page can be built and tested before the database exists.
// Prices, stock and market prices below are SAMPLE values, not verified market data.
// In Phase 7 they are replaced by real records from the Supabase "products" table,
// and in Phase 8 market prices come from the "market_prices" table entered by the Admin.

export const CROPS = [
  { slug: 'palay', name: 'Rice (Palay)', icon: '/images/products/pill-rice.png' },
  { slug: 'mani', name: 'Peanuts (Mani)', icon: '/images/products/pill-peanuts.png' },
  { slug: 'monggo', name: 'Mung Beans (Monggo)', icon: '/images/products/pill-mungbeans.png' },
  { slug: 'mais', name: 'Corn (Mais)', icon: '/images/products/pill-corn.png' },
]

// produce_condition: 'Normal' or 'Ugly' (same values as the approved Data Dictionary)
export const SAMPLE_PRODUCTS = [
  { id: 'sample-1', name: 'Rice (Palay)', crop: 'palay', price: 24, unit: 'kg', stock: 120, condition: 'Normal', discount: 0, image: '/images/products/rice.jpg' },
  { id: 'sample-2', name: 'Peanuts (Mani)', crop: 'mani', price: 90, unit: 'kg', stock: 40, condition: 'Normal', discount: 0, image: '/images/products/peanuts.jpg' },
  { id: 'sample-3', name: 'Corn (Mais)', crop: 'mais', price: 18, unit: 'kg', stock: 0, condition: 'Normal', discount: 0, image: '/images/products/corn.jpg' },
  { id: 'sample-4', name: 'Mung Beans (Monggo)', crop: 'monggo', price: 110, unit: 'kg', stock: 25, condition: 'Normal', discount: 0, image: '/images/products/mungbeans.jpg' },
  { id: 'sample-5', name: 'Rice (Palay)', crop: 'palay', price: 24, unit: 'kg', stock: 60, condition: 'Ugly', discount: 20, image: '/images/products/ugly-rice.jpg' },
  { id: 'sample-6', name: 'Peanuts (Mani)', crop: 'mani', price: 90, unit: 'kg', stock: 15, condition: 'Ugly', discount: 25, image: '/images/products/ugly-peanuts.jpg' },
  { id: 'sample-7', name: 'Corn (Mais)', crop: 'mais', price: 18, unit: 'kg', stock: 30, condition: 'Ugly', discount: 15, image: '/images/products/ugly-corn.jpg' },
  { id: 'sample-8', name: 'Mung Beans (Monggo)', crop: 'monggo', price: 110, unit: 'kg', stock: 10, condition: 'Ugly', discount: 20, image: '/images/products/ugly-mungbeans.jpg' },
]

// SAMPLE market price records (Php per kg) for the Predictive Pricing Advisor chart.
// Same columns as the approved market_prices table: average price, demand level, supply level, date.
export const SAMPLE_MARKET_PRICES = {
  palay: {
    weekly: [
      { date: '2026-05-21', price: 23 }, { date: '2026-05-23', price: 21 }, { date: '2026-05-25', price: 22.5 },
      { date: '2026-05-26', price: 24 }, { date: '2026-05-27', price: 23.5 },
    ],
    monthly: [
      { date: '2026-01-15', price: 21 }, { date: '2026-02-15', price: 20.5 }, { date: '2026-03-15', price: 22 },
      { date: '2026-04-15', price: 23 }, { date: '2026-05-15', price: 23.5 },
    ],
    demand: 'High',
    supply: 'Medium',
  },
  mani: {
    weekly: [
      { date: '2026-05-21', price: 88 }, { date: '2026-05-23', price: 84 }, { date: '2026-05-25', price: 86 },
      { date: '2026-05-26', price: 91 }, { date: '2026-05-27', price: 89 },
    ],
    monthly: [
      { date: '2026-01-15', price: 82 }, { date: '2026-02-15', price: 85 }, { date: '2026-03-15', price: 87 },
      { date: '2026-04-15', price: 86 }, { date: '2026-05-15', price: 89 },
    ],
    demand: 'Medium',
    supply: 'Low',
  },
  monggo: {
    weekly: [
      { date: '2026-05-21', price: 108 }, { date: '2026-05-23', price: 102 }, { date: '2026-05-25', price: 105 },
      { date: '2026-05-26', price: 112 }, { date: '2026-05-27', price: 109 },
    ],
    monthly: [
      { date: '2026-01-15', price: 98 }, { date: '2026-02-15', price: 101 }, { date: '2026-03-15', price: 104 },
      { date: '2026-04-15', price: 107 }, { date: '2026-05-15', price: 109 },
    ],
    demand: 'Medium',
    supply: 'Medium',
  },
  mais: {
    weekly: [
      { date: '2026-05-21', price: 17.5 }, { date: '2026-05-23', price: 16 }, { date: '2026-05-25', price: 17 },
      { date: '2026-05-26', price: 18.5 }, { date: '2026-05-27', price: 18 },
    ],
    monthly: [
      { date: '2026-01-15', price: 16 }, { date: '2026-02-15', price: 16.5 }, { date: '2026-03-15', price: 17 },
      { date: '2026-04-15', price: 17.5 }, { date: '2026-05-15', price: 18 },
    ],
    demand: 'Low',
    supply: 'High',
  },
}

export const BENEFITS = [
  { title: 'Reduce Food Waste', text: 'Giving good food a second chance.', icon: '/images/products/icon-waste.png' },
  { title: 'Save More Money', text: 'Quality produce at better prices.', icon: '/images/products/icon-money.png' },
  { title: 'Support Farmers', text: 'More income and opportunities for our local farmers.', icon: '/images/products/icon-farmer.png' },
  { title: 'Sustainable Choice', text: 'Better for you and better for the planet.', icon: '/images/products/icon-sustainable.png' },
]
