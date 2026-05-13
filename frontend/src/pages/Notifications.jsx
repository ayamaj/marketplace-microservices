import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function describe(n) {
  switch (n.type) {
    case 'order.created':
      return `Nouvelle commande ${n.payload?.orderId?.slice(0, 8) ?? ''} — ${n.payload?.total ?? ''} TND`;
    case 'payment.success':
      return `Paiement confirmé pour la commande ${n.payload?.orderId?.slice(0, 8) ?? ''}`;
    case 'stock.low':
      return `Stock faible — ${n.payload?.title || n.payload?.productId} (${n.payload?.stock} restant)`;
    case 'account.created':
      return `Bienvenue ${n.payload?.email || ''}`;
    default:
      return n.type;
  }
}

export default function Notifications() {
  const { profile } = useAuth();
  const [items, setItems] = useState([]);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('mine');

  async function load() {
    if (!profile) return;
    setErr('');
    try {
      const path = filter === 'mine'
        ? `/notifications?recipient=${encodeURIComponent(profile.email)}`
        : '/notifications';
      const data = await api(path);
      setItems(data);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load();
  }, [profile?.id, filter]);

  if (!profile) return <p className="muted">Connectez-vous pour voir vos notifications.</p>;

  return (
    <div>
      <h2>Notifications</h2>
      <div className="row" style={{ marginBottom: '0.75rem' }}>
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="mine">Mes notifications</option>
          {profile.role === 'admin' && <option value="all">Toutes (admin)</option>}
        </select>
        <button type="button" className="btn" onClick={load}>
          Rafraîchir
        </button>
      </div>
      {err && <div className="alert err">{err}</div>}
      {!items.length ? (
        <p className="muted">
          Aucune notification (assurez-vous que Kafka tourne pour recevoir des événements
          automatiques, ou créez une commande).
        </p>
      ) : (
        <table className="card">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Détails</th>
              <th>Destinataire</th>
            </tr>
          </thead>
          <tbody>
            {items.map((n) => (
              <tr key={n.id}>
                <td style={{ fontSize: '0.8rem' }}>{n.createdAt}</td>
                <td>
                  <span className="badge">{n.type}</span>
                </td>
                <td>{describe(n)}</td>
                <td style={{ fontSize: '0.8rem' }}>{n.recipient}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
