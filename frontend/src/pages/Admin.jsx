import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Admin() {
  const { profile } = useAuth();
  const [users, setUsers] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [err, setErr] = useState('');

  async function load() {
    setErr('');
    try {
      const [u, p, o, pay] = await Promise.all([
        api('/auth/users'),
        api('/products'),
        api('/orders'),
        api('/payments/history').catch(() => []),
      ]);
      setUsers(u);
      setProducts(p);
      setOrders(o);
      setPayments(pay);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    if (profile?.role === 'admin') load();
  }, [profile?.role]);

  async function removeUser(id) {
    if (!confirm('Supprimer cet utilisateur ?')) return;
    await api(`/admin/auth/user/${id}`, { method: 'DELETE' });
    load();
  }

  async function removeProduct(id) {
    if (!confirm('Supprimer ce produit ?')) return;
    await api(`/products/${id}`, { method: 'DELETE' });
    load();
  }

  if (!profile || profile.role !== 'admin') {
    return <p className="muted">Espace réservé aux administrateurs.</p>;
  }

  const stats = {
    users: users.length,
    sellers: users.filter((u) => u.role === 'seller').length,
    clients: users.filter((u) => u.role === 'client').length,
    products: products.length,
    orders: orders.length,
    paidOrders: orders.filter((o) => o.status === 'paid').length,
    revenue: payments
      .filter((p) => p.status === 'completed')
      .reduce((s, p) => s + Number(p.amount || 0), 0),
  };

  return (
    <div>
      <h2>Administration</h2>
      {err && <div className="alert err">{err}</div>}

      <div className="grid">
        <div className="card">
          <div className="muted">Utilisateurs</div>
          <strong style={{ fontSize: '1.6rem' }}>{stats.users}</strong>
          <div className="muted">{stats.clients} clients · {stats.sellers} vendeurs</div>
        </div>
        <div className="card">
          <div className="muted">Produits</div>
          <strong style={{ fontSize: '1.6rem' }}>{stats.products}</strong>
        </div>
        <div className="card">
          <div className="muted">Commandes</div>
          <strong style={{ fontSize: '1.6rem' }}>{stats.orders}</strong>
          <div className="muted">{stats.paidOrders} payées</div>
        </div>
        <div className="card">
          <div className="muted">Revenu (paiements complétés)</div>
          <strong style={{ fontSize: '1.6rem' }}>{stats.revenue.toFixed(2)} TND</strong>
        </div>
      </div>

      <h3 style={{ marginTop: '1.5rem' }}>Utilisateurs</h3>
      <table className="card">
        <thead>
          <tr>
            <th>Username</th>
            <th>Email</th>
            <th>Rôle</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.username}</td>
              <td>{u.email}</td>
              <td>
                <span className="badge">{u.role}</span>
              </td>
              <td>
                {u.id !== profile.id && (
                  <button type="button" className="btn" onClick={() => removeUser(u.id)}>
                    Supprimer
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 style={{ marginTop: '1.5rem' }}>Produits</h3>
      <table className="card">
        <thead>
          <tr>
            <th>Titre</th>
            <th>Catégorie</th>
            <th>Prix</th>
            <th>Stock</th>
            <th>Vendeur</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>{p.title}</td>
              <td>{p.category}</td>
              <td>{p.price}</td>
              <td>{p.stock}</td>
              <td style={{ fontSize: '0.78rem' }}>{p.sellerId}</td>
              <td>
                <button type="button" className="btn" onClick={() => removeProduct(p.id)}>
                  Supprimer
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 style={{ marginTop: '1.5rem' }}>Commandes récentes</h3>
      <table className="card">
        <thead>
          <tr>
            <th>ID</th>
            <th>Client</th>
            <th>Total</th>
            <th>Statut</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>
          {orders.slice(0, 20).map((o) => (
            <tr key={o.id}>
              <td style={{ fontSize: '0.78rem' }}>{o.id}</td>
              <td style={{ fontSize: '0.78rem' }}>{o.userId}</td>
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
