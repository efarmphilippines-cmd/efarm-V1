// Fixed text and pictures for the Home page (from the Figma design).
// Farmers, harvest dates, weather and advisories are loaded live (database and Open-Meteo).

export const CATEGORIES = [
  { name: 'Corn (Mais)', slug: 'mais', image: '/images/home/cat-corn.png' },
  { name: 'Mung Beans', slug: 'monggo', image: '/images/home/cat-mungbeans.png' },
  { name: 'Peanuts', slug: 'mani', image: '/images/home/cat-peanuts.png' },
  { name: 'Rice (Palay)', slug: 'palay', image: '/images/home/cat-rice.png' },
]


export const FEATURES = [
  { title: 'Fresh Farm Products', text: 'Hundreds of fresh vegetables and crops from farms.', icon: '/images/home/icon-fresh.png' },
  { title: 'Direct from Farmers', text: 'Purchase straight from smallholder farmers.', icon: '/images/home/icon-direct.png' },
  { title: 'Farm-to-Table Transparency', text: 'Know where your food comes from. Quality you can trust.', icon: '/images/home/icon-transparency.png' },
  { title: 'Pure & Organic', text: 'Grow fresh produce our directly from farms.', icon: '/images/home/icon-organic.png' },
]

export const WHY_CHOOSE = [
  { title: 'Farm Fresh Products', text: 'Picked fresh from farms', icon: '/images/home/why-fresh.png' },
  { title: 'Direct from Farmers', text: 'No middleman, fair prices', icon: '/images/home/why-direct.png' },
  { title: 'Affordable Prices', text: 'Quality products at reasonable prices', icon: '/images/home/why-affordable.png' },
  { title: 'Support Local Farmers', text: 'Empowering local communities', icon: '/images/home/why-support.png' },
]
