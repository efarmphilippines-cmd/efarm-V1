import './Placeholder.css'

// TEMPORARY: marks a page that is not built yet, so every menu link already works.
// Each Placeholder is replaced by the real Figma screen in later steps.
export default function Placeholder({ title, figmaFrame, phase }) {
  return (
    <section className="placeholder container">
      <h1>{title}</h1>
      <p>
        This page is not built yet. It will be built from the Figma frame <strong>{figmaFrame}</strong> in {phase}.
      </p>
    </section>
  )
}
