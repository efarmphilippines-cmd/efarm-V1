import { BrowserRouter, Routes, Route } from 'react-router'
import { CartProvider } from './context/CartContext'
import { AuthProvider } from './context/AuthContext'
import RequireRole from './components/RequireRole'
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
import Account from './pages/Account'
import FarmerDashboard from './pages/FarmerDashboard'
import AdminDashboard from './pages/AdminDashboard'
import FarmerProducts from './pages/FarmerProducts'
import ProductDetail from './pages/ProductDetail'
import Checkout from './pages/Checkout'
import OrderConfirmation from './pages/OrderConfirmation'
import MyOrders from './pages/MyOrders'
import FarmerOrders from './pages/FarmerOrders'
import AdminMarketPrices from './pages/AdminMarketPrices'
import { ForgotPassword, ResetPassword } from './pages/PasswordReset'

// The list of pages and their web addresses.
// Every page inside <Layout> gets the Header and Footer automatically.
// Login and Register are outside it, because their Figma screens have no header or footer.
// <AuthProvider> knows who is logged in; <CartProvider> lets every page use the same shopping cart.
export default function App() {
  return (
    <AuthProvider>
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
              <Route path="/product" element={<ProductDetail />} />
              <Route path="/checkout" element={<RequireRole roles={['buyer']}><Checkout /></RequireRole>} />
              <Route path="/orders" element={<RequireRole roles={['buyer']}><MyOrders /></RequireRole>} />
              <Route path="/orders/confirmation" element={<RequireRole roles={['buyer']}><OrderConfirmation /></RequireRole>} />
              <Route path="/harvest" element={<Harvest />} />
              {/* Logged-in pages: RequireRole sends visitors to Login and blocks the wrong role */}
              <Route path="/account" element={<RequireRole><Account /></RequireRole>} />
              <Route path="/farmer" element={<RequireRole roles={['farmer']}><FarmerDashboard /></RequireRole>} />
              <Route path="/farmer/orders" element={<RequireRole roles={['farmer']}><FarmerOrders /></RequireRole>} />
              <Route path="/farmer/products" element={<RequireRole roles={['farmer']}><FarmerProducts /></RequireRole>} />
              <Route path="/admin/prices" element={<RequireRole roles={['admin']}><AdminMarketPrices /></RequireRole>} />
              <Route path="/admin" element={<RequireRole roles={['admin']}><AdminDashboard /></RequireRole>} />
              {/* Developer-only Supabase check: exists during `npm run dev`, not on the live website */}
              {import.meta.env.DEV && <Route path="/check" element={<ConnectionCheck />} />}
              <Route path="*" element={<NotFound />} />
            </Route>
            {/* Login and Register are full-screen in Figma, so they sit outside <Layout> (no header or footer) */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
          </Routes>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  )
}
