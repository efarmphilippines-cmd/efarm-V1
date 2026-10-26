// Form checks for Login and Register. Each function returns an error message, or '' when the value is OK.

export function checkName(value) {
  const text = value.trim()
  if (!text) return 'Please enter your full name.'
  if (text.length < 2) return 'Your name looks too short.'
  return ''
}

export function checkEmail(value) {
  const text = value.trim()
  if (!text) return 'Please enter your email address.'
  // something@something.something
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'Please enter a valid email address, like juan@gmail.com.'
  return ''
}

// Philippine mobile numbers: 09XXXXXXXXX or +639XXXXXXXXX (spaces and dashes allowed)
export function checkPhone(value) {
  const digits = value.replace(/[\s-]/g, '')
  if (!digits) return 'Please enter your contact number.'
  if (!/^(09\d{9}|\+639\d{9})$/.test(digits)) return 'Use a mobile number like 09171234567 or +639171234567.'
  return ''
}

export function checkShopName(value) {
  if (!value.trim()) return 'Please enter your shop or farm name.'
  return ''
}

// At least 8 characters with at least one letter and one number
// Password rules, shared by the live checklist on Register / Reset Password and by the final check
export const PASSWORD_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (v) => v.length >= 8 },
  { id: 'letter', label: 'At least one letter', test: (v) => /[A-Za-z]/.test(v) },
  { id: 'number', label: 'At least one number', test: (v) => /\d/.test(v) },
]

export function checkNewPassword(value) {
  if (!value) return 'Please create a password.'
  if (!PASSWORD_RULES[0].test(value)) return 'Use at least 8 characters.'
  if (!PASSWORD_RULES[1].test(value) || !PASSWORD_RULES[2].test(value)) return 'Use at least one letter and one number.'
  return ''
}

export function checkConfirm(password, confirm) {
  if (!confirm) return 'Please type your password again.'
  if (password !== confirm) return 'The passwords do not match.'
  return ''
}

export function checkLoginPassword(value) {
  if (!value) return 'Please enter your password.'
  return ''
}

// ---------- Product form (farmer) ----------
// Returns an object of error messages; an empty object means everything is OK.
export function checkProductForm(form, imageFile) {
  const errors = {}
  const name = form.product_name.trim()
  if (name.length < 2) errors.product_name = 'Please enter the product name.'
  else if (name.length > 120) errors.product_name = 'Keep the name under 120 characters.'

  if (!form.category_id) errors.category_id = 'Choose the crop.'

  const price = Number(form.price)
  if (form.price === '' || !Number.isFinite(price) || price <= 0) errors.price = 'Enter a price greater than 0.'
  else if (!/^\d+(\.\d{1,2})?$/.test(String(form.price).trim())) errors.price = 'Use up to 2 decimal places, like 52.50.'
  else if (price > 1000000) errors.price = 'That price looks too high. Please check it.'

  if (form.stock === '' || !/^\d+$/.test(String(form.stock).trim())) errors.stock = 'Enter a whole number (0 or more).'
  else if (Number(form.stock) > 1000000) errors.stock = 'That stock looks too high. Please check it.'

  if (form.produce_condition === 'Ugly') {
    const discount = Number(form.discount_percentage)
    if (form.discount_percentage === '' || !Number.isFinite(discount) || discount < 1 || discount > 90)
      errors.discount_percentage = 'Ugly Produce needs a discount from 1 to 90%.'
  }

  if (form.expected_harvest_start && form.expected_harvest_end && form.expected_harvest_end < form.expected_harvest_start)
    errors.expected_harvest_end = 'The end date must be on or after the start date.'

  if (imageFile) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(imageFile.type)) errors.image = 'Use a JPG, PNG or WEBP photo.'
    else if (imageFile.size > 5 * 1024 * 1024) errors.image = 'The photo must be 5 MB or smaller.'
  }
  return errors
}
