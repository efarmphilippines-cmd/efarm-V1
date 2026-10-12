// Text and pictures for the About Us page (Figma frame: About us, node 178:639).
// Spelling mistakes in the Figma text were corrected here (see comments).

export const HERO_POINTS = [
  { title: 'Support Local Farmers', text: 'We empower farmers by giving them a direct marketplace.', icon: '/images/about/icon-sprout.png' },
  { title: 'Better for Everyone', text: 'Fresh produce for you, fair income for them, a better planet for all.', icon: '/images/about/icon-bay-leaf.png' },
]

export const PROMISES = [
  '100% Fresh & Quality Produce',
  'Fair Prices & Transparent Deals',
  'Sustainable & Eco-friendly',
  'Direct from Trusted Farmers',
]

export const MISSION_VISION_VALUES = [
  {
    title: 'Our Mission',
    text: 'To build a trusted marketplace that connects farmers directly with consumers and promotes local agriculture.',
    icon: '/images/about/icon-goal.png',
  },
  {
    title: 'Our Vision',
    // Figma: "accesible" and "grow together sustainability"
    text: 'A future where local farmers thrive, healthy food is accessible to all, and communities grow together sustainably.',
    icon: '/images/about/icon-eye.png',
  },
  {
    title: 'Our Values',
    // Figma: "Intergrity" and "everythingg"
    text: 'Integrity, transparency, sustainability, and community. These values guide everything we do at eFarm.',
    icon: '/images/about/icon-heart.png',
  },
]

// "5" partner farmers matches the sample farmer profiles; it will be counted
// from approved farmer accounts in the database in Phase 7.
export const ABOUT_IMPACT = [
  { value: '5', label: 'Partner Farmers', icon: '/images/about/icon-crowd.png' },
  { value: '4', label: 'Crop Categories', icon: '/images/about/icon-veg-box.png' },
  { value: 'Fresh', label: 'Farm Products', icon: '/images/about/icon-box.png' },
  { value: 'Direct', label: 'Farm-to-Table', icon: '/images/about/icon-truck.png' },
  { value: 'Quality', label: 'Guaranteed', icon: '/images/about/icon-star.png' },
]

export const JOURNEY = [
  { title: 'Harvest', text: 'Farmers grow and harvest quality crops with care.', photo: '/images/about/story-harvest.jpg', alt: 'Harvesting a grain field' },
  { title: 'List Products', text: 'Farmers list their fresh produce on eFarm.', photo: '/images/about/story-basket.jpg', alt: 'Basket of corn, peanuts, mung beans and palay' },
  { title: 'Customer Order', text: 'Customers browse and place orders easily.', photo: '/images/about/story-office.jpg', alt: 'Customer ordering on a laptop' },
  { title: 'Delivery', text: 'Products are delivered safely and on time.', photo: '/images/about/story-delivery.jpg', alt: 'Farmer handing a box of produce to a customer' },
  { title: 'Enjoy Fresh Produce', text: 'Healthy, fresh, and local food for every home.', photo: '/images/about/story-family.jpg', alt: 'Family sharing a meal with fresh produce' },
]
