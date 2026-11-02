import { WHY_CHOOSE } from '../data/demoHome'
import './WhyChoose.css'

// Yellow box with 4 reasons. Used on Home ("Why choose eFarm?")
// and on Products ("Why Buy from eFarm?"), exactly like the Figma frames.
// plain = the lighter look used on the refreshed Home page (it already sits on a yellow section,
// so the extra yellow box and black border are left out). Products keeps the original look.
export default function WhyChoose({ title, plain = false }) {
  if (plain) {
    return (
      <div className="why-plain">
        <h2 className="why-plain__title">{title}</h2>
        <ul className="why-plain__cards">
          {WHY_CHOOSE.map((item) => (
            <li key={item.title} className="why-plain__card">
              <span className="why-plain__icon">
                <img src={item.icon} alt="" />
              </span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ul>
      </div>
    )
  }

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
