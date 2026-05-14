import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function statusBadge(status) {
  const map = {
    paid: 'badge-success',
    pending: 'badge-warn',
    created: 'badge-primary',
    cancelled: 'badge-danger',
    failed: 'badge-danger',
  };
  return <span className={`badge ${map[status] || ''}`}>{status}</span>;
}

export default function Orders() {
  const { profile } = useAuth();
  const [orders, setOrders] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!profile) return;
    api(`/orders?userId=${encodeURIComponent(profile.id)}`)
      .then(setOrders)
      .catch((e) => setErr(e.message));
  }, [profile?.id]);

  if (!profile) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
        <h3>🔒 Connectez-vous</h3>
        <p className="muted">Vous devez être connecté pour consulter vos commandes.</p>
        <Link to="/login" className="btn btn-primary">
          Se connecter
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">Mes commandes</h2>
          <p className="section-sub">Historique de vos achats et statut de paiement.</p>
        </div>
        <span className="badge badge-primary">{orders.length} commandes</span>
      </div>

      {err && <div className="alert err">{err}</div>}

      {!orders.length ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <div style={{ fontSize: '2.5rem' }}>📦</div>
          <h3 style={{ margin: '0.5rem 0' }}>Aucune commande pour le moment</h3>
          <p className="muted">Passez votre première commande depuis le catalogue.</p>
          <Link to="/catalog" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
            Voir les produits
          </Link>
        </div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Total</th>
              <th>Statut</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.82rem' }}>
                  {o.id}
                </td>
                <td style={{ fontWeight: 700 }}>{Number(o.total).toFixed(2)} TND</td>
                <td>{statusBadge(o.status)}</td>
                <td className="muted" style={{ fontSize: '0.85rem' }}>{o.createdAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
