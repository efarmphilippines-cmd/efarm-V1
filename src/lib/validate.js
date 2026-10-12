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
export function checkNewPassword(value) {
  if (!value) return 'Please create a password.'
  if (value.length < 8) return 'Use at least 8 characters.'
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'Use at least one letter and one number.'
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
