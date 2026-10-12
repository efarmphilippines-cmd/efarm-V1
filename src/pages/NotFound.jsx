import { Link } from 'react-router'

export default function NotFound() {
  return (
    <section className="container" style={{ padding: '64px 0', textAlign: 'center' }}>
      <h1 style={{ fontFamily: 'var(--font-display)' }}>Page not found</h1>
      <p>
        <Link to="/" style={{ color: 'var(--green)', textDecoration: 'underline' }}>Go back to the home page</Link>
      </p>
    </section>
  )
}
