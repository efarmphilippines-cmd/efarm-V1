import { useEffect } from 'react'

// Gentle "fade up" as content scrolls into view. No animation library: one IntersectionObserver.
// - Only runs when the browser supports it AND the visitor has not asked for reduced motion.
// - Anything that cannot be animated simply stays visible (nothing is ever hidden for good).
// - New content (products loading, filters changing) is picked up automatically.
// The look itself is in styles/motion.css.
const TARGETS = [
  '.page-head', '.home-head', '.products-head',
  '.tracker-card', '.fresh-tile', '.farmer-cards > li', '.why-plain__card', '.home-cta',
  '.product-grid > li', '.benefits > li', '.shop-toolbar', '.pricing__intro', '.pricing__panel', '.ugly-banner__text',
  '.featured__cards > li', '.farmers-why__intro', '.farmers-why__cards > li', '.farmers-impact__cards > li', '.practices__cards > li',
  '.about-points > li', '.promise', '.purpose__cards > li', '.about-impact__head', '.about-impact__box > li', '.journey__steps > li',
  '.support-cards > li', '.touch__items > li', '.contact-form-card', '.faq__item', '.location', '.shop-banner__text',
  '.cart__farm', '.cart__summary', '.cart__empty',
].join(', ')

export function useScrollReveal(pageKey) {
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const root = document.documentElement
    root.classList.add('reveal-on')
    const seen = new WeakSet()

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('is-revealed')
          observer.unobserve(entry.target)
        })
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    )

    function scan() {
      document.querySelectorAll(TARGETS).forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        // Items in the same row appear one after another (small stagger, at most 5 steps)
        const index = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0
        el.style.setProperty('--reveal-delay', `${Math.min(Math.max(index, 0), 5) * 70}ms`)
        el.classList.add('reveal')
        observer.observe(el)
      })
    }

    scan()
    const main = document.querySelector('main') || document.body
    const watcher = new MutationObserver(scan)
    watcher.observe(main, { childList: true, subtree: true })

    return () => {
      observer.disconnect()
      watcher.disconnect()
    }
  }, [pageKey])
}
