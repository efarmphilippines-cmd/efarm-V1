// A farmer's profile photo, or their initials in a circle when there is no photo yet
export default function FarmerAvatar({ farmer, className = '' }) {
  if (farmer.avatar_url) {
    return <img src={farmer.avatar_url} alt={`Photo of ${farmer.full_name}`} className={className} />
  }
  const initials = farmer.full_name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
  return (
    <span className={`${className} avatar-initials`} role="img" aria-label={farmer.full_name}>
      {initials}
    </span>
  )
}
