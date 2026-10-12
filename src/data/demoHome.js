// DEMO DATA for the Home page.
// Everything in this file is sample content copied from the Figma design.
// It is shown with a "Sample" label on the page and will be replaced by
// real Supabase records (farmers, harvest schedule) and the weather API in Phases 7-8.

export const CATEGORIES = [
  { name: 'Corn (Mais)', slug: 'mais', image: '/images/home/cat-corn.png' },
  { name: 'Mung Beans', slug: 'monggo', image: '/images/home/cat-mungbeans.png' },
  { name: 'Peanuts', slug: 'mani', image: '/images/home/cat-peanuts.png' },
  { name: 'Rice (Palay)', slug: 'palay', image: '/images/home/cat-rice.png' },
]

export const HARVEST_TIMELINE = [
  { stage: 'Planting', dates: 'May 15 - June 10' },
  { stage: 'Tilling', dates: 'June 11 - July 05' },
  { stage: 'Harvest Start', dates: 'July 06 onwards', highlight: true },
]

export const SAMPLE_ALERTS = [
  {
    level: 'red',
    title: 'RED ALERT',
    message: 'Heavy rain forecast for the next 48hrs. Monitor all low lying areas.',
    icon: '/images/home/icon-alert-drop.png',
  },
  {
    level: 'yellow',
    title: 'YELLOW ALERT',
    message: 'Light blight reported, inspect plants immediately.',
    icon: '/images/home/icon-alert-bug.png',
  },
  {
    level: 'green',
    title: 'GREEN ADVISORY',
    message: 'Environment optimal, no check required.',
    icon: '/images/home/icon-alert-sun.png',
  },
]

export const FEATURES = [
  { title: 'Fresh Farm Products', text: 'Hundreds of fresh vegetables and crops from farms.', icon: '/images/home/icon-fresh.png' },
  { title: 'Direct from Farmers', text: 'Purchase straight from smallholder farmers.', icon: '/images/home/icon-direct.png' },
  { title: 'Farm-to-Table Transparency', text: 'Know where your food comes from. Quality you can trust.', icon: '/images/home/icon-transparency.png' },
  { title: 'Pure & Organic', text: 'Grow fresh produce our directly from farms.', icon: '/images/home/icon-organic.png' },
]

export const SAMPLE_FARMERS = [
  {
    name: 'Ramil Fabia',
    photo: '/images/home/farmer-ramil.jpg',
    badges: ['Verified', 'Veteran Farmer'],
    bio: 'Specializing in Organic Vegetables and Root Crops. Sustainable practices for 3 generations.',
  },
  {
    name: 'Boslo Lagman',
    photo: '/images/home/farmer-boslo.jpg',
    badges: ['Verified'],
    bio: 'Master of Heirloom Rice Varieties. Over 40 years of experience.',
  },
  {
    name: 'Jesse Juguilion',
    photo: '/images/home/farmer-jesse.jpg',
    badges: ['Verified', 'Local Source', 'Market Direct'],
    bio: 'Premier Mung Bean and Legume Cultivator. Supplying direct to market.',
  },
]

export const WHY_CHOOSE = [
  { title: 'Farm Fresh Products', text: 'Picked fresh from farms', icon: '/images/home/why-fresh.png' },
  { title: 'Direct from Farmers', text: 'No middleman, fair prices', icon: '/images/home/why-direct.png' },
  { title: 'Affordable Prices', text: 'Quality products at reasonable prices', icon: '/images/home/why-affordable.png' },
  { title: 'Support Local Farmers', text: 'Empowering local communities', icon: '/images/home/why-support.png' },
]
