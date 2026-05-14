import { Link, NavLink } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

const navClass = ({ isActive }) => `nav-link${isActive ? ' active' : ''}`;

function Initials({ name = '' }) {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  const letters = parts.map((p) => p[0]?.toUpperCase() || '').join('') || '?';
  return <span className="avatar">{letters}</span>;
}

export default function Layout({ children }) {
  const { profile, logout } = useAuth();

  return (
    <div className="layout">
      <header className="nav">
        <Link to="/" className="brand">
          <span className="brand-mark">M</span>
          <span className="brand-text">Marketplace</span>
        </Link>

        <nav className="nav-links">
          <NavLink to="/" className={navClass} end>
            Accueil
          </NavLink>
          <NavLink to="/catalog" className={navClass}>
            Catalogue
          </NavLink>
          {profile && (
            <>
              <NavLink to="/cart" className={navClass}>
                Panier
              </NavLink>
              <NavLink to="/orders" className={navClass}>
                Commandes
              </NavLink>
              <NavLink to="/payments" className={navClass}>
                Paiements
              </NavLink>
              <NavLink to="/notifications" className={navClass}>
                Notifications
              </NavLink>
            </>
          )}
          {profile?.role === 'seller' && (
            <NavLink to="/seller" className={navClass}>
              Vendeur
            </NavLink>
          )}
          {profile?.role === 'admin' && (
            <NavLink to="/admin" className={navClass}>
              Admin
            </NavLink>
          )}
        </nav>

        <div className="row" style={{ gap: '0.4rem' }}>
          {!profile && (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">
                Connexion
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                Inscription
              </Link>
            </>
          )}
          {profile && (
            <>
              <Link to="/profile" className="nav-user" title="Mon profil">
                <Initials name={profile.username || profile.email} />
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  {profile.username}
                </span>
              </Link>
              <button type="button" className="btn btn-sm" onClick={logout}>
                Déconnexion
              </button>
            </>
          )}
        </div>
      </header>

      <main>{children}</main>

      <footer className="footer">
        © {new Date().getFullYear()} Marketplace — Architecture microservices · Node.js · React
      </footer>
    </div>
  );
}
