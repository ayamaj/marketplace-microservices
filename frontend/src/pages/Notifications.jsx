import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function describe(n) {
  switch (n.type) {
    case 'order.created':
      return `Nouvelle commande ${n.payload?.orderId?.slice(0, 8) ?? ''} — ${n.payload?.total ?? ''} TND`;
    case 'payment.success':
    case 'payment.completed':
      return `Paiement confirmé pour la commande ${n.payload?.orderId?.slice(0, 8) ?? ''}`;
    case 'stock.low':
      return `Stock faible — ${n.payload?.title || n.payload?.productId} (${n.payload?.stock} restant)`;
    case 'account.created':
      return `Bienvenue ${n.payload?.email || ''}`;
    default:
      return n.type;
  }
}

function typeBadge(type) {
  if (type?.includes('payment')) return 'badge-success';
  if (type?.includes('stock')) return 'badge-warn';
  if (type?.includes('order')) return 'badge-primary';
  return '';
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
      const path =
        filter === 'all' && profile.role === 'admin'
          ? '/notifications?all=true'
          : '/notifications';
      const data = await api(path);
      const list = Array.isArray(data) ? data : [];
      const email = String(profile.email || '').trim().toLowerCase();
      const uid = profile.id;
      setItems(
        filter === 'mine'
          ? list.filter((n) => {
              const r = String(n.recipient || '').toLowerCase();
              if (email && r === email) return true;
              const pUid = n.payload?.userId || n.payload?.user_id;
              return uid && pUid && pUid === uid;
            })
          : list
      );
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load();
  }, [profile?.id, filter]);

  if (!profile) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
        <h3>🔒 Connectez-vous</h3>
        <p className="muted">Connectez-vous pour consulter vos notifications.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">Notifications</h2>
          <p className="section-sub">
            Suivez en temps réel les évènements liés à votre compte.
          </p>
        </div>
        <span className="badge badge-primary">{items.length}</span>
      </div>

      <div className="toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="mine">Mes notifications</option>
          {profile.role === 'admin' && <option value="all">Toutes (admin)</option>}
        </select>
        <button type="button" className="btn" onClick={load}>
          ↻ Rafraîchir
        </button>
      </div>

      {err && <div className="alert err">{err}</div>}

      {!items.length ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <div style={{ fontSize: '2.5rem' }}>🔔</div>
          <h3 style={{ margin: '0.5rem 0' }}>Aucune notification</h3>
          <p className="muted">
            Créez un compte, passez une commande ou effectuez un paiement pour en générer.
          </p>
        </div>
      ) : (
        <table>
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
                <td className="muted" style={{ fontSize: '0.82rem' }}>{n.createdAt}</td>
                <td>
                  <span className={`badge ${typeBadge(n.type)}`}>{n.type}</span>
                </td>
                <td>{describe(n)}</td>
                <td className="muted" style={{ fontSize: '0.82rem' }}>{n.recipient}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
