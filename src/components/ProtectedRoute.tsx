import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../context/useAuth'

function ProtectedRoute() {
  const { session, loading } = useAuth()

  if (loading) {
    return (
      <div className="loading-page">
        <p>Caricamento...</p>
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

export default ProtectedRoute