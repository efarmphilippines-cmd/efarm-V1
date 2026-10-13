import { Link } from 'react-router'
import { useAuth } from '../context/AuthContext'
import { STATUS_LABEL } from './Account'
import './Dashboard.css'

// Farmer Dashboard (farmers only): approval status and links to the farmer tools.
export default function FarmerDashboard() {
  const { profile } = useAuth()
  const status = profile.account_status

  return (
    <section className="dash container">
      <h1 className="dash__title">Farmer Dashboard</h1>
      <p className="dash__hello">
        Hello, {profile.full_name}{profile.farm_name ? ` of ${profile.farm_name}` : ''}!
      </p>

      {status === 'pending' && (
        <div className="dash-banner dash-banner--pending" role="status">
          <h2>Your farmer account is waiting for approval</h2>
          <p>
            An eFarm admin will check your details. Once approved, you can list your palay, monggo, mani and mais here.
            You can already complete your farm details in <Link to="/account">My Account</Link>.
          </p>
        </div>
      )}

      {status === 'active' && (
        <div className="dash-banner dash-banner--ok" role="status">
          <h2>Your account is approved</h2>
          <p>Buyers can now see your farm name on eFarm.</p>
        </div>
      )}

      {(status === 'rejected' || status === 'suspended') && (
        <div className="dash-banner dash-banner--bad" role="status">
          <h2>{STATUS_LABEL[status]}</h2>
          <p>Please contact eFarm through the Contact page for help.</p>
        </div>
      )}

      <div className="dash-grid">
        <div className="dash-card">
          <h2>My Products</h2>
          <p>Add your palay, monggo, mani and mais with prices, stock and photos.</p>
          {status === 'active' ? (
            <Link to="/farmer/products" className="btn btn--green">Manage my products</Link>
          ) : (
            <p className="dash-soon">Available after your account is approved.</p>
          )}
        </div>
        <div className="dash-card">
          <h2>Orders</h2>
          <p>Confirm orders, record payments and mark them completed.</p>
          {status === 'active' ? (
            <Link to="/farmer/orders" className="btn btn--green">View orders</Link>
          ) : (
            <p className="dash-soon">Available after your account is approved.</p>
          )}
        </div>
        <div className="dash-card">
          <h2>My Details</h2>
          <p>Farm name, location, contact number and a short story about your farm.</p>
          <Link to="/account" className="btn btn--green">Edit my details</Link>
        </div>
      </div>
    </section>
  )
}
