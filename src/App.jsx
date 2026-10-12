import { BrowserRouter, Routes, Route } from 'react-router'

// Temporary page that checks fonts and colors loaded.
// It will be replaced by the real Home page in Phase 3.
function SetupCheck() {
  const colors = ['--green', '--green-bright', '--yellow-button', '--yellow-card', '--cream', '--red-alert']
  return (
    <main style={{ padding: 40 }}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 54 }}>
        Fresh Products, <span style={{ color: 'var(--green-bright)' }}>Farmers</span>
      </h1>
      <p>Poppins body text. If this looks rounded and modern, the fonts loaded.</p>
      <div style={{ display: 'flex', gap: 12 }}>
        {colors.map((c) => (
          <div key={c} style={{ width: 80, height: 80, borderRadius: 16, background: `var(${c})`, border: '1px solid #000' }} />
        ))}
      </div>
    </main>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SetupCheck />} />
      </Routes>
    </BrowserRouter>
  )
}