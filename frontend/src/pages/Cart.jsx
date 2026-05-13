import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Cart() {
  const { profile } = useAuth();
  const [items, setItems] = useState([]);
  const [err, setErr] = useState('');

  async function load() {
    if (!profile) return;
    setErr('');
    try {
      const data = await api(`/cart/${profile.id}`);
      setItems(data.items || []);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load();
  }, [profile?.id]);

  async function removeLine(pid) {
    await api(`/cart/${profile.id}/items/${pid}`, { method: 'DELETE' });
    load();
  }

  async function checkout() {
    setErr('');
    try {
      await api('/orders', {
        method: 'POST',
        body: { userId: profile.id, fromCart: true },
      });
      setItems([]);
      window.location.href = '/orders';
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!profile) return <p className="muted">Connectez-vous pour voir le panier.</p>;

  const total = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

  return (
    <div>
      <h2>Panier</h2>
      {err && <div className="alert err">{err}</div>}
      {!items.length ? (
        <p className="muted">Panier vide. <Link to="/catalog">Catalogue</Link></p>
      ) : (
        <>
          <table className="card">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Qté</th>
                <th>Prix</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.productId}>
                  <td>{i.productId}</td>
                  <td>{i.quantity}</td>
                  <td>{i.unitPrice}</td>
                  <td>
                    <button type="button" className="btn" onClick={() => removeLine(i.productId)}>
                      Retirer
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            <strong>Total : {total.toFixed(2)} TND</strong>
          </p>
          <button type="button" className="btn btn-primary" onClick={checkout}>
            Valider la commande
          </button>
          <p className="muted" style={{ marginTop: '0.75rem' }}>
            Le paiement est déclenché automatiquement via Kafka (service paiement).
          </p>
        </>
      )}
    </div>
  );
}
