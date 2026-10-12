// SAMPLE FARMER PROFILES for the Farmers page, copied from the Figma design.
// In Phase 7 these come from the Supabase "profiles" table (farm_name, farm_location, bio),
// showing only farmers whose account the Admin has approved.

// The Figma design shows them in two groups; the round arrow switches between groups.
export const FEATURED_FARMERS = [
  [
    { name: 'Henry Mercado', years: 40, photo: '/images/farmers/henry-mercado.jpg' },
    { name: 'Rodel Fabia', years: 25, photo: '/images/farmers/rodel-fabia.jpg' },
    { name: 'Boslo Lagman', years: 30, photo: '/images/farmers/boslo-lagman.jpg' },
  ],
  [
    { name: 'Ramil Fabia', years: 30, photo: '/images/farmers/ramil-fabia.jpg' },
    { name: 'Jessie Juguilion', years: 25, photo: '/images/farmers/jessie-juguilion.jpg' },
  ],
]

export const WHY_FARMERS = [
  { title: 'Farm Fresh Products', text: 'Handpicked and harvested with care.', icon: '/images/farmers/why-leaf.png' },
  { title: 'Fair Income for Farmers', text: 'We ensure fair prices and better earnings.', icon: '/images/farmers/why-income.png' },
  { title: 'No middlemen', text: 'Directly from farms to your table.', icon: '/images/farmers/why-truck.png' },
  { title: 'Support Local Communities', text: 'Empowering local farmers and families.', icon: '/images/farmers/why-heart.png' },
]

// Numbers from the approved documents: about 5 farmers in Sitio Gardunio and 4 crops.
export const IMPACT = [
  { value: '5', label: 'Partner Farmers', text: 'Working hard to provide quality products.', icon: '/images/farmers/impact-crowd.png' },
  { value: '4', label: 'Crop Categories', text: 'Offering a diverse selection of fresh produce.', icon: '/images/farmers/impact-box.png' },
  { value: '100%', label: 'Fresh Harvest', text: 'Working hard to provide quality produce.', icon: '/images/farmers/impact-leaf.png' },
  { value: 'Direct', label: 'Farm-to-Table', text: 'Eliminating middlemen to bring values straight to you.', icon: '/images/farmers/impact-house.png' },
]

export const PRACTICES = [
  { title: 'Quality Seeds', text: 'We use high-quality seeds to ensure healthy and productive crops.', icon: '/images/farmers/practice-seeds.png' },
  { title: 'Sustainable Farming', text: 'We follow eco-friendly practices that protect our soil and environment.', icon: '/images/farmers/practice-sustainable.png' },
  { title: 'Careful Harvesting', text: 'We harvest our crops at the right time for maximum freshness.', icon: '/images/farmers/practice-harvesting.png' },
  { title: 'Fresh Delivery', text: 'We deliver fresh produce straight from our farms to your table.', icon: '/images/farmers/practice-delivery.png' },
]
