import { NavLink, useNavigate } from 'react-router'
import { useAuth } from '../context/useAuth'

function Sidebar() {
  const navigate = useNavigate()
  const { session, signOut } = useAuth()

  async function handleSignOut() {
    try {
      await signOut()

      navigate('/login', {
        replace: true,
      })
    } catch (error) {
      console.error('Errore durante il logout:', error)
    }
  }

  return (
    <aside className="sidebar">
      <h1>OrderFlow</h1>

      <nav>
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            isActive ? 'active' : undefined
          }
        >
          Dashboard
        </NavLink>

        <NavLink
          to="/customers"
          className={({ isActive }) =>
            isActive ? 'active' : undefined
          }
        >
          Clienti
        </NavLink>

        <NavLink
          to="/orders"
          className={({ isActive }) =>
            isActive ? 'active' : undefined
          }
        >
          Ordini
        </NavLink>

        <NavLink
          to="/products"
          className={({ isActive }) =>
            isActive ? 'active' : undefined
          }
        >
          Prodotti
        </NavLink>
      </nav>

      <div className="sidebar-footer">
        <p>{session?.user.email}</p>

        <button type="button" onClick={handleSignOut}>
          Esci
        </button>
      </div>
    </aside>
  )
}

export default Sidebar