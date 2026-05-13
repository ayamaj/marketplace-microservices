import { Link, NavLink } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

const linkStyle = ({ isActive }) => ({
  fontWeight: isActive ? 700 : 500,
  color: isActive ? 'var(--text)' : 'var(--muted)',
});

export default function Layout({ children }) {
  const { profile, logout } = useAuth();

  return (
    <div className="layout">
      <header className="nav">
        <Link to="/" className="brand">
          Marketplace
        </Link>
        <nav className="nav-links">
          <NavLink to="/" style={linkStyle} end>
            Accueil
          </NavLink>
          <NavLink to="/catalog" style={linkStyle}>
            Catalogue
          </NavLink>
          <NavLink to="/cart" style={linkStyle}>
            Panier
          </NavLink>
          <NavLink to="/orders" style={linkStyle}>
            Commandes
          </NavLink>
          <NavLink to="/payments" style={linkStyle}>
            Paiements
          </NavLink>
          <NavLink to="/notifications" style={linkStyle}>
            Notifications
          </NavLink>
          <NavLink to="/profile" style={linkStyle}>
            Profil
          </NavLink>
          {profile?.role === 'seller' && (
            <NavLink to="/seller" style={linkStyle}>
              Vendeur
            </NavLink>
          )}
          {profile?.role === 'admin' && (
            <NavLink to="/admin" style={linkStyle}>
              Admin
            </NavLink>
          )}
          {!profile && (
            <>
              <NavLink to="/login" style={linkStyle}>
                Connexion
              </NavLink>
              <NavLink to="/register" style={linkStyle}>
                Inscription
              </NavLink>
            </>
          )}
          {profile && (
            <button type="button" className="btn" onClick={logout}>
              Déconnexion ({profile.username})
            </button>
          )}
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
