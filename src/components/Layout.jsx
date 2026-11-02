import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import Header from './Header'
import Footer from './Footer'

// Wraps every public page: the shared Header on top, the page in the middle, the Footer at the bottom.
// <Outlet /> is where React Router puts the current page.
// The header floats over the page (transparent at the top, white after scrolling).
// Pages whose first section is a full-width photo hero let that photo run under the header;
// every other page gets top padding, so its content starts below the header.
const HERO_PAGES = ['/', '/products', '/farmers', '/about', '/contact']

export default function Layout() {
  const { pathname } = useLocation()
  const heroUnderHeader = HERO_PAGES.includes(pathname)

  // Opening another page starts at its top (otherwise the old scroll position was kept)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <>
      <Header />
      <main className={heroUnderHeader ? 'site-main' : 'site-main site-main--offset'}>
        <Outlet />
      </main>
      <Footer />
    </>
  )
}
