import { Outlet } from 'react-router'
import Header from './Header'
import Footer from './Footer'

// Wraps every public page: Header on top, the page in the middle, Footer at the bottom.
// <Outlet /> is where React Router puts the current page.
export default function Layout() {
  return (
    <>
      <Header />
      <main>
        <Outlet />
      </main>
      <Footer />
    </>
  )
}
