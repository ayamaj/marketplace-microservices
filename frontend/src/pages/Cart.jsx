import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Cart() {
  const { profile } = useAuth();
  const [items, setItems] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    try {
      await api('/orders', {
        method: 'POST',
        body: { userId: profile.id, userEmail: profile.email, fromCart: true },
      });
      setItems([]);
      window.location.href = '/orders';
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
        <h3>🔒 Connectez-vous</h3>
        <p className="muted">Vous devez être connecté pour consulter votre panier.</p>
        <Link to="/login" className="btn btn-primary">
          Se connecter
        </Link>
      </div>
    );
  }

  const total = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const count = items.reduce((s, i) => s + i.quantity, 0);

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">Mon panier</h2>
          <p className="section-sub">{count} {count > 1 ? 'articles' : 'article'} dans votre panier.</p>
        </div>
      </div>

      {err && <div className="alert err">{err}</div>}

      {!items.length ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <div style={{ fontSize: '2.5rem' }}>🛒</div>
          <h3 style={{ margin: '0.5rem 0' }}>Votre panier est vide</h3>
          <p className="muted">Découvrez nos produits dans le catalogue.</p>
          <Link to="/catalog" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
            Aller au catalogue
          </Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1.25rem', gridTemplateColumns: '1fr', alignItems: 'start' }}>
          <table>
            <thead>
              <tr>
                <th>Produit</th>
                <th>Quantité</th>
                <th>Prix unitaire</th>
                <th>Sous-total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.productId}>
                  <td style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.82rem' }}>
                    {i.productId}
                  </td>
                  <td>
                    <span className="badge badge-primary">×{i.quantity}</span>
                  </td>
                  <td>{Number(i.unitPrice).toFixed(2)} TND</td>
                  <td style={{ fontWeight: 700 }}>
                    {(i.quantity * i.unitPrice).toFixed(2)} TND
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => removeLine(i.productId)}
                    >
                      Retirer
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div
            className="card card-elevated"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div className="muted" style={{ fontSize: '0.85rem' }}>Total à payer</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800 }}>
                <span className="gradient-text">{total.toFixed(2)} TND</span>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={checkout}
              disabled={busy}
              style={{ padding: '0.85rem 1.5rem', fontSize: '1rem' }}
            >
              {busy ? 'Traitement…' : 'Valider la commande →'}
            </button>
          </div>

          <p className="muted" style={{ margin: 0 }}>
            Le paiement est déclenché automatiquement (Kafka si disponible, sinon REST vers le
            service paiement) et une notification est créée.
          </p>
        </div>
      )}
    </div>
  );
}
