// Fixed text and pictures for the Home page (from the Figma design).
// Farmers, harvest dates, weather and advisories are loaded live (database and Open-Meteo).

export const CATEGORIES = [
  // Same order as the crop buttons on the Products page. `photo` is the larger picture used by the Home cards.
  { name: 'Rice', local: 'Palay', slug: 'palay', image: '/images/home/cat-rice.png', photo: '/images/products/rice.jpg' },
  { name: 'Peanuts', local: 'Mani', slug: 'mani', image: '/images/home/cat-peanuts.png', photo: '/images/products/peanuts.jpg' },
  { name: 'Mung Beans', local: 'Monggo', slug: 'monggo', image: '/images/home/cat-mungbeans.png', photo: '/images/products/mungbeans.jpg' },
  { name: 'Corn', local: 'Mais', slug: 'mais', image: '/images/home/cat-corn.png', photo: '/images/products/corn.jpg' },
]


export const FEATURES = [
  { title: 'Fresh Farm Products', text: 'Palay, mais, monggo and mani from local farms.', icon: '/images/home/icon-fresh.png' },
  { title: 'Direct from Farmers', text: 'Purchase straight from smallholder farmers.', icon: '/images/home/icon-direct.png' },
  { title: 'Farm-to-Table Transparency', text: 'Know where your food comes from. Quality you can trust.', icon: '/images/home/icon-transparency.png' },
  { title: 'Grown Locally', text: 'Grown by farmers in San Fabian, Pangasinan.', icon: '/images/home/icon-organic.png' },
]

export const WHY_CHOOSE = [
  { title: 'Farm Fresh Products', text: 'Picked fresh from farms', icon: '/images/home/why-fresh.png' },
  { title: 'Direct from Farmers', text: 'No middleman, fair prices', icon: '/images/home/why-direct.png' },
  { title: 'Affordable Prices', text: 'Quality products at reasonable prices', icon: '/images/home/why-affordable.png' },
  { title: 'Support Local Farmers', text: 'Empowering local communities', icon: '/images/home/why-support.png' },
]
