import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function ProductDetail() {
  const { id } = useParams();
  const { profile } = useAuth();
  const [p, setP] = useState(null);
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api(`/products/${id}`).then(setP).catch(() => setP(null));
  }, [id]);

  async function addToCart() {
    setMsg('');
    if (!profile) {
      setMsg('Connectez-vous pour ajouter au panier.');
      return;
    }
    try {
      await api(`/cart/${profile.id}/items`, {
        method: 'POST',
        body: { productId: p.id, quantity: qty, unitPrice: p.price },
      });
      setMsg('Ajouté au panier.');
    } catch (e) {
      setMsg(e.message);
    }
  }

  if (!p) return <p className="muted">Chargement ou produit introuvable…</p>;

  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <h2>{p.title}</h2>
      <p className="muted">{p.description}</p>
      <p>
        <span className="badge">{p.category}</span> · {p.price} TND · stock {p.stock}
      </p>
      {p.image && (
        <p>
          <img src={p.image.startsWith('http') ? p.image : `/api${p.image}`} alt="" style={{ maxWidth: '100%', borderRadius: 8 }} />
        </p>
      )}
      <div className="row">
        <label>
          Qté{' '}
          <input type="number" min={1} max={p.stock} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
        </label>
        <button type="button" className="btn btn-primary" onClick={addToCart} disabled={p.stock < 1}>
          Ajouter au panier
        </button>
      </div>
      {msg && <p className="muted">{msg}</p>}
    </div>
  );
}
