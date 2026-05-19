import { Link, NavLink } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';

const navClass = ({ isActive }) => `nav-link${isActive ? ' active' : ''}`;

function Initials({ name = '' }) {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  const letters = parts.map((p) => p[0]?.toUpperCase() || '').join('') || '?';
  return <span className="avatar">{letters}</span>;
}

function roleBadgeClass(role) {
  if (role === 'admin') return 'badge badge-primary';
  if (role === 'seller') return 'badge badge-warn';
  return 'badge badge-success';
}

function roleLabel(role) {
  if (role === 'admin') return 'Admin';
  if (role === 'seller') return 'Vendeur';
  if (role === 'client') return 'Client';
  return role || '';
}

/** Liens de navigation selon le rôle connecté. */
function navItemsForRole(role) {
  const items = [
    { to: '/', label: 'Accueil', end: true },
    { to: '/catalog', label: 'Catalogue' },
  ];

  if (!role) return items;

  if (role === 'client') {
    items.push(
      { to: '/cart', label: 'Panier' },
      { to: '/orders', label: 'Mes commandes' },
      { to: '/payments', label: 'Paiements' }
    );
  }

  if (role === 'seller') {
    items.push({ to: '/seller', label: 'Espace vendeur' });
  }

  if (role === 'admin') {
    items.push({ to: '/admin', label: 'Administration' });
  }

  items.push({ to: '/notifications', label: 'Notifications' });

  return items;
}

export default function Layout({ children }) {
  const { profile, logout, loading } = useAuth();
  const role = profile?.role;
  const navItems = navItemsForRole(role);

  return (
    <div className="layout">
      <header className="nav">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            🛒
          </span>
          <span className="brand-text">Marketplace</span>
        </Link>

        <nav className="nav-links" aria-label="Navigation principale">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} className={navClass} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="row" style={{ gap: '0.4rem' }}>
          {!profile && !loading && (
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
                  {profile.username || profile.email}
                </span>
                <span className={roleBadgeClass(role)} style={{ marginLeft: '0.25rem' }}>
                  {roleLabel(role)}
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
        © {new Date().getFullYear()} Marketplace — Tous droits réservés · Boutique en ligne
      </footer>
    </div>
  );
}
