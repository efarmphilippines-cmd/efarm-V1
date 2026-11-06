import { Navigate } from 'react-router'
import { useAuth } from '../context/AuthContext'

// Farmer pages that need an APPROVED account (My Products, Orders). Farmers who are still waiting
// go to "Verify your account". The database blocks unapproved farmers too; this keeps the screens clear.
export default function FarmerGate({ children }) {
  const { profile } = useAuth()
  if (profile && profile.user_role === 'farmer' && profile.account_status !== 'active') {
    return <Navigate to="/farmer/verify" replace />
  }
  return children
}
