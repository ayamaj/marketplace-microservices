import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Orders() {
  const { profile } = useAuth();
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    if (!profile) return;
    api(`/orders?userId=${encodeURIComponent(profile.id)}`).then(setOrders);
  }, [profile?.id]);

  if (!profile) return <p className="muted">Connectez-vous.</p>;

  return (
    <div>
      <h2>Mes commandes</h2>
      <table className="card">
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
              <td style={{ fontSize: '0.8rem' }}>{o.id}</td>
              <td>{o.total}</td>
              <td>
                <span className="badge">{o.status}</span>
              </td>
              <td>{o.createdAt}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
