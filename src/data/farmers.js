// Text for the Farmers page. The farmer cards and the "Partner Farmers" number come from
// the database (approved farmers only); see src/lib/useFarmers.js.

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
