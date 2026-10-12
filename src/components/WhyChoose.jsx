import { WHY_CHOOSE } from '../data/demoHome'
import './WhyChoose.css'

// Yellow box with 4 reasons. Used on Home ("Why choose eFarm?")
// and on Products ("Why Buy from eFarm?"), exactly like the Figma frames.
export default function WhyChoose({ title }) {
  return (
    <section className="why-box container">
      <h2 className="section-title section-title--small">
        <img src="/images/home/icon-leaf.png" alt="" width="40" height="40" />
        {title}
      </h2>
      <ul className="why-cards">
        {WHY_CHOOSE.map((item) => (
          <li key={item.title} className="why-card">
            <span className="oval">
              <img src={item.icon} alt="" />
            </span>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
