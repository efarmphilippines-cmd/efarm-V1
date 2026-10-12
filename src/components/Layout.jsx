import { Outlet, useLocation } from 'react-router'
import Header from './Header'
import Footer from './Footer'

// Wraps every public page: Header on top, the page in the middle, Footer at the bottom.
// <Outlet /> is where React Router puts the current page.
// The Home page uses the transparent header drawn over its hero photo (as in Figma).
export default function Layout() {
  const { pathname } = useLocation()
  const isHome = pathname === '/'

  return (
    <>
      <Header variant={isHome ? 'overlay' : 'green'} />
      <main>
        <Outlet />
      </main>
      <Footer />
    </>
  )
}
