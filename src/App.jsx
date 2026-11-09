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
import AdminLogin from './pages/AdminLogin'
import ProfileSetup from './pages/ProfileSetup'
import OrderDetails from './pages/OrderDetails'
import OrderReceipt from './pages/OrderReceipt'
import MyReports from './pages/MyReports'
import CancellationPolicy from './pages/CancellationPolicy'
import PrivacyPolicy from './pages/PrivacyPolicy'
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
import FarmerOrderDetails from './pages/FarmerOrderDetails'
import FarmerVerify from './pages/FarmerVerify'
import FarmerSales from './pages/FarmerSales'
import FarmerNotifications from './pages/FarmerNotifications'
import FarmerGate from './components/FarmerGate'
import FarmerAccount, { FarmerSettings } from './pages/FarmerAccount'
import FarmerProfile from './pages/FarmerProfile'
import AdminMarketPrices from './pages/AdminMarketPrices'
import AdminOrders from './pages/AdminOrders'
import AdminReports from './pages/AdminReports'
import AdminProducts from './pages/AdminProducts'
import AdminFarmers from './pages/AdminFarmers'
import AdminVerification from './pages/AdminVerification'
import AdminFeedback from './pages/AdminFeedback'
import AdminReviews from './pages/AdminReviews'
import AdminEmails from './pages/AdminEmails'
import AdminRefunds from './pages/AdminRefunds'
import FarmerRefunds from './pages/FarmerRefunds'
import RateProducts from './pages/RateProducts'
import RefundRequest from './pages/RefundRequest'
import MyRefunds from './pages/MyRefunds'
import AdminFarmerSales from './pages/AdminFarmerSales'
import AdminNotifications from './pages/AdminNotifications'
import AdminUsers from './pages/AdminUsers'
import AdminInventory from './pages/AdminInventory'
import AdminAdmins from './pages/AdminAdmins'
import AdminSearch from './pages/AdminSearch'
import AdminAccount from './pages/AdminAccount'
import AdminPayments from './pages/AdminPayments'
import AdminProfile, { AdminSettings } from './pages/AdminProfile'
import AdminLayout from './components/admin/AdminLayout'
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
              <Route path="/farmers/view" element={<FarmerProfile />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/product" element={<ProductDetail />} />
              <Route path="/checkout" element={<RequireRole roles={['buyer']}><Checkout /></RequireRole>} />
              <Route path="/orders" element={<RequireRole roles={['buyer']}><MyOrders /></RequireRole>} />
              <Route path="/orders/confirmation" element={<RequireRole roles={['buyer']}><OrderConfirmation /></RequireRole>} />
              <Route path="/orders/view" element={<RequireRole roles={['buyer']}><OrderDetails /></RequireRole>} />
              <Route path="/orders/rate" element={<RequireRole roles={['buyer']}><RateProducts /></RequireRole>} />
              <Route path="/orders/refund" element={<RequireRole roles={['buyer']}><RefundRequest /></RequireRole>} />
              <Route path="/account/refunds" element={<RequireRole roles={['buyer']}><MyRefunds /></RequireRole>} />
              <Route path="/policy/cancellation" element={<CancellationPolicy />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/account/reports" element={<RequireRole roles={['buyer']}><MyReports /></RequireRole>} />
              <Route path="/orders/receipt" element={<RequireRole roles={['buyer']}><OrderReceipt /></RequireRole>} />
              <Route path="/harvest" element={<Harvest />} />
              {/* Logged-in pages: RequireRole sends visitors to Login and blocks the wrong role */}
              <Route path="/account" element={<RequireRole><Account /></RequireRole>} />
              <Route path="/account/setup" element={<RequireRole roles={['buyer']}><ProfileSetup /></RequireRole>} />
              <Route path="/farmer" element={<RequireRole roles={['farmer']}><FarmerDashboard /></RequireRole>} />
              <Route path="/farmer/orders" element={<RequireRole roles={['farmer']}><FarmerGate><FarmerOrders /></FarmerGate></RequireRole>} />
              <Route path="/farmer/orders/view" element={<RequireRole roles={['farmer']}><FarmerGate><FarmerOrderDetails /></FarmerGate></RequireRole>} />
              <Route path="/farmer/products" element={<RequireRole roles={['farmer']}><FarmerGate><FarmerProducts /></FarmerGate></RequireRole>} />
              <Route path="/farmer/profile" element={<RequireRole roles={['farmer']}><FarmerAccount /></RequireRole>} />
              <Route path="/farmer/notifications" element={<RequireRole roles={['farmer']}><FarmerNotifications /></RequireRole>} />
              <Route path="/farmer/refunds" element={<RequireRole roles={['farmer']}><FarmerGate><FarmerRefunds /></FarmerGate></RequireRole>} />
              <Route path="/farmer/sales" element={<RequireRole roles={['farmer']}><FarmerGate><FarmerSales /></FarmerGate></RequireRole>} />
              <Route path="/farmer/verify" element={<RequireRole roles={['farmer']}><FarmerVerify /></RequireRole>} />
              <Route path="/farmer/settings" element={<RequireRole roles={['farmer']}><FarmerSettings /></RequireRole>} />
              {/* Developer-only Supabase check: exists during `npm run dev`, not on the live website */}
              {import.meta.env.DEV && <Route path="/check" element={<ConnectionCheck />} />}
              <Route path="*" element={<NotFound />} />
            </Route>
            {/* Admin panel: its own top bar and left menu (Figma admin frames), admins only */}
            <Route element={<RequireRole roles={['admin']}><AdminLayout /></RequireRole>}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/orders" element={<AdminOrders />} />
              <Route path="/admin/products" element={<AdminProducts />} />
              <Route path="/admin/farmers" element={<AdminFarmers />} />
              <Route path="/admin/verification" element={<AdminVerification />} />
              <Route path="/admin/feedback" element={<AdminFeedback />} />
              <Route path="/admin/reviews" element={<AdminReviews />} />
              <Route path="/admin/emails" element={<AdminEmails />} />
              <Route path="/admin/refunds" element={<AdminRefunds />} />
              <Route path="/admin/farmer-sales" element={<AdminFarmerSales />} />
              <Route path="/admin/notifications" element={<AdminNotifications />} />
              <Route path="/admin/users" element={<AdminUsers />} />
              <Route path="/admin/inventory" element={<AdminInventory />} />
              <Route path="/admin/prices" element={<AdminMarketPrices />} />
              <Route path="/admin/reports" element={<AdminReports />} />
              <Route path="/admin/admins" element={<AdminAdmins />} />
              <Route path="/admin/search" element={<AdminSearch />} />
              <Route path="/admin/accounts/view" element={<AdminAccount />} />
              <Route path="/admin/payments" element={<AdminPayments />} />
              <Route path="/admin/profile" element={<AdminProfile />} />
              <Route path="/admin/settings" element={<AdminSettings />} />
            </Route>
            {/* Login and Register are full-screen in Figma, so they sit outside <Layout> (no header or footer) */}
            <Route path="/login" element={<Login />} />
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
          </Routes>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  )
}
