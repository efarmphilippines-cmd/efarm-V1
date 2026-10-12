import { BrowserRouter, Routes, Route } from 'react-router'
import { CartProvider } from './context/CartContext'
import Layout from './components/Layout'
import Home from './pages/Home'
import Products from './pages/Products'
import Farmers from './pages/Farmers'
import About from './pages/About'
import Contact from './pages/Contact'
import Cart from './pages/Cart'
import Harvest from './pages/Harvest'
import Login from './pages/Login'
import Register from './pages/Register'
import NotFound from './pages/NotFound'
import ConnectionCheck from './pages/ConnectionCheck'

// The list of pages and their web addresses.
// Every page inside <Layout> gets the Header and Footer automatically.
// Login and Register are outside it, because their Figma screens have no header or footer.
// <CartProvider> lets every page use the same shopping cart.
export default function App() {
  return (
    <CartProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/products" element={<Products />} />
            <Route path="/farmers" element={<Farmers />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/harvest" element={<Harvest />} />
            {/* Developer-only Supabase check: exists during `npm run dev`, not on the live website */}
            {import.meta.env.DEV && <Route path="/check" element={<ConnectionCheck />} />}
            <Route path="*" element={<NotFound />} />
          </Route>
          {/* Login and Register are full-screen in Figma, so they sit outside <Layout> (no header or footer) */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Routes>
      </BrowserRouter>
    </CartProvider>
  )
}
