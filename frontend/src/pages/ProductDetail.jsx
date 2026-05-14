import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function ProductDetail() {
  const { id } = useParams();
  const { profile } = useAuth();
  const [p, setP] = useState(null);
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState(false);

  useEffect(() => {
    api(`/products/${id}`)
      .then(setP)
      .catch(() => setP(null));
  }, [id]);

  async function addToCart() {
    setMsg('');
    setOk(false);
    if (!profile) {
      setMsg('Connectez-vous pour ajouter au panier.');
      return;
    }
    try {
      await api(`/cart/${profile.id}/items`, {
        method: 'POST',
        body: { productId: p.id, quantity: qty, unitPrice: p.price },
      });
      setMsg('Produit ajouté au panier avec succès.');
      setOk(true);
    } catch (e) {
      setMsg(e.message);
      setOk(false);
    }
  }

  if (!p) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
        <h3>Produit introuvable</h3>
        <p className="muted">Le produit demandé n'existe pas ou a été retiré.</p>
        <Link to="/catalog" className="btn btn-primary">Retour au catalogue</Link>
      </div>
    );
  }

  const stockStatus =
    p.stock <= 0 ? 'badge-danger' : p.stock < 5 ? 'badge-warn' : 'badge-success';
  const stockLabel = p.stock <= 0 ? 'Rupture' : `${p.stock} en stock`;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.5rem', maxWidth: 960 }}>
      <Link to="/catalog" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}>
        ← Retour au catalogue
      </Link>

      <div
        className="card"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.2fr)',
          gap: '2rem',
          padding: '0',
          overflow: 'hidden',
        }}
      >
        <div
          className="product-thumb"
          style={{ aspectRatio: 'auto', minHeight: 280, fontSize: '5rem' }}
        >
          {p.image ? (
            <img
              src={p.image.startsWith('http') ? p.image : `/api${p.image}`}
              alt={p.title}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            p.title?.charAt(0)?.toUpperCase()
          )}
        </div>

        <div style={{ padding: '1.5rem 1.75rem 1.5rem 0', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div>
            <span className="badge badge-primary">{p.category}</span>
            <span className={`badge ${stockStatus}`} style={{ marginLeft: '0.4rem' }}>
              {stockLabel}
            </span>
          </div>

          <h2 style={{ margin: 0 }}>{p.title}</h2>
          <p className="muted" style={{ margin: 0 }}>{p.description}</p>

          <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.5rem' }}>
            <span className="gradient-text">{Number(p.price).toFixed(2)} TND</span>
          </div>

          <div className="row" style={{ marginTop: '0.5rem' }}>
            <div className="field" style={{ marginBottom: 0, maxWidth: 110 }}>
              <label htmlFor="qty">Quantité</label>
              <input
                id="qty"
                type="number"
                min={1}
                max={p.stock}
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={addToCart}
              disabled={p.stock < 1}
              style={{ alignSelf: 'flex-end' }}
            >
              🛒 Ajouter au panier
            </button>
          </div>

          {msg && (
            <div className={`alert ${ok ? 'ok' : 'err'}`} style={{ marginTop: '0.25rem' }}>
              {msg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
