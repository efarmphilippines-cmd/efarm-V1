// Text for the Contact page (Figma frame: Contact, node 178:833).
// Phone, email, address and hours match the footer so the site never shows two different answers.

export const CONTACT = {
  phoneDisplay: '+ (63) 976 352 5009',
  phoneLink: 'tel:+639763525009',
  email: '423003222@ntc.edu.ph', // Figma showed "support@eFarm.con" (not a real inbox)
  hours: 'Mon - Fri 9am - 5pm, Sat 10am - 6pm', // same as the footer "Working Time"
  address: 'Sitio Gardunio, Brgy. Binday, San Fabian, Pangasinan, Philippines',
  mapLink: 'https://www.google.com/maps/search/?api=1&query=Sitio+Gardunio+Binday+San+Fabian+Pangasinan',
}

export const SUPPORT_CARDS = [
  { title: 'Fast Response', text: 'We reply as soon as possible.', icon: '/images/contact/icon-response.png' },
  { title: 'Friendly Support', text: 'Our team is here to help you.', icon: '/images/contact/icon-support.png' }, // Figma: "is help to you"
  { title: 'Trusted & Secure', text: 'Your information is always safe.', icon: '/images/contact/icon-secure.png' },
  { title: 'We Care', text: 'Your satisfaction matters to us.', icon: '/images/contact/icon-we-care.png' }, // Figma: "satisfication"
]

// Answers describe how eFarm really works (see the plan doc). Payments are only RECORDED:
// eFarm does not connect to GCash.
export const FAQS = [
  {
    question: 'How do I place an order?',
    answer:
      'Create a free Buyer account, browse the Products page, add items to your cart and check out. The farmer then confirms your order, and you can follow its status in your account.',
  },
  {
    question: 'How is delivery handled?',
    answer:
      'At checkout you choose farm pickup or delivery. Delivery is arranged by the farmer within the area, and the farmer updates your order status when it is on the way and when it is delivered.',
  },
  {
    question: 'What payment methods are accepted?',
    answer:
      'Cash on Delivery or GCash. For GCash, you pay using your own GCash app and type the reference number at checkout so the farmer can check it. eFarm records the payment but does not process it.',
  },
  {
    question: 'What if my products arrive damaged?',
    answer:
      'Call or email us right away with your order number and a photo of the items. We will contact the farmer and help you settle it.',
  },
]
