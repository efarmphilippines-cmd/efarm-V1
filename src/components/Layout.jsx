import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import Header from './Header'
import Footer from './Footer'
import { ShoppingBag } from './CartExtras'
import { useScrollReveal } from '../lib/useScrollReveal'

// Wraps every public page: the shared Header on top, the page in the middle, the Footer at the bottom.
// <Outlet /> is where React Router puts the current page.
// The header floats over the page (transparent at the top, white after scrolling).
// Pages whose first section is a full-width photo hero let that photo run under the header;
// every other page gets top padding, so its content starts below the header.
const HERO_PAGES = ['/', '/products', '/farmers', '/about', '/contact', '/harvest']
// Pages that paint their own full-width sections (they already run into the footer hills)
const OWN_BACKGROUND_PAGES = [] // (the Cart page now sits on the canvas too)

export default function Layout() {
  const { pathname } = useLocation()
  const heroUnderHeader = HERO_PAGES.includes(pathname)
  // Every other page sits on ONE continuous "canvas": the approved sage gradient plus the farm pattern,
  // from under the header all the way down behind the footer hills (no white gap, no hard edge).
  const canvas = !heroUnderHeader && !OWN_BACKGROUND_PAGES.includes(pathname)
  const mainClass = heroUnderHeader ? 'site-main' : canvas ? 'site-main site-main--offset site-main--canvas ag-pattern' : 'site-main site-main--offset'

  // Content fades up gently as it scrolls into view (turned off for reduced motion)
  useScrollReveal(pathname)

  // Opening another page starts at its top (otherwise the old scroll position was kept)
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' }) // jump, not the smooth scroll used for in-page links
  }, [pathname])

  return (
    <>
      <Header />
      <main className={mainClass}>
        <Outlet />
      </main>
      <Footer />
      <ShoppingBag />
    </>
  )
}
