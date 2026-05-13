import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function SellerDashboard() {
  const { profile } = useAuth();
  const [products, setProducts] = useState([]);
  const [cats, setCats] = useState([]);
  const [orders, setOrders] = useState([]);
  const [form, setForm] = useState({
    title: '',
    description: '',
    price: '',
    stock: '10',
    category: '',
    image: null,
  });
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState('');

  async function load() {
    if (!profile) return;
    setErr('');
    try {
      const [plist, clist, allOrders] = await Promise.all([
        api(`/products?sellerId=${encodeURIComponent(profile.id)}`),
        api('/categories'),
        api('/orders'),
      ]);
      setProducts(plist);
      setCats(clist);
      if (!form.category && clist[0]) setForm((f) => ({ ...f, category: clist[0].name }));
      const productIds = new Set(plist.map((p) => p.id));
      const mine = allOrders.filter((o) =>
        (o.items || []).some((i) => productIds.has(i.productId))
      );
      setOrders(mine);
    } catch (e) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    load().catch(() => {});
  }, [profile?.id]);

  function resetForm() {
    setEditing(null);
    setForm({
      title: '',
      description: '',
      price: '',
      stock: '10',
      category: cats[0]?.name || '',
      image: null,
    });
  }

  async function submitProduct(e) {
    e.preventDefault();
    setErr('');
    try {
      const hasFile = form.image && typeof form.image !== 'string';
      let body;
      let headers;
      if (hasFile) {
        body = new FormData();
        body.append('title', form.title);
        body.append('description', form.description);
        body.append('price', String(Number(form.price)));
        body.append('stock', String(Number(form.stock)));
        body.append('category', form.category);
        body.append('sellerId', profile.id);
        body.append('image', form.image);
      } else {
        body = {
          title: form.title,
          description: form.description,
          price: Number(form.price),
          stock: Number(form.stock),
          category: form.category,
          sellerId: profile.id,
        };
        headers = undefined;
      }
      if (editing) {
        await api(`/products/${editing}`, { method: 'PUT', body, headers });
      } else {
        await api('/products', { method: 'POST', body, headers });
      }
      resetForm();
      load();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function startEdit(p) {
    setEditing(p.id);
    setForm({
      title: p.title,
      description: p.description || '',
      price: String(p.price),
      stock: String(p.stock),
      category: p.category,
      image: null,
    });
  }

  async function removeProduct(id) {
    if (!confirm('Supprimer ce produit ?')) return;
    try {
      await api(`/products/${id}`, { method: 'DELETE' });
      if (editing === id) resetForm();
      load();
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!profile || profile.role !== 'seller') {
    return <p className="muted">Espace réservé aux vendeurs.</p>;
  }

  return (
    <div>
      <h2>Dashboard vendeur</h2>
      {err && <div className="alert err">{err}</div>}
      <div className="grid">
        <form className="card" onSubmit={submitProduct}>
          <h3>{editing ? 'Modifier produit' : 'Nouveau produit'}</h3>
          <p>
            <input
              placeholder="Titre"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
          </p>
          <p>
            <textarea
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={3}
              style={{ width: '100%' }}
            />
          </p>
          <p className="row">
            <input
              placeholder="Prix"
              type="number"
              step="0.01"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              required
            />
            <input
              placeholder="Stock"
              type="number"
              value={form.stock}
              onChange={(e) => setForm({ ...form, stock: e.target.value })}
            />
          </p>
          <p>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {cats.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </p>
          <p>
            <label className="muted">Image (optionnel)</label>
            <br />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setForm({ ...form, image: e.target.files?.[0] || null })}
            />
          </p>
          <p className="row">
            <button className="btn btn-primary" type="submit">
              {editing ? 'Mettre à jour' : 'Publier'}
            </button>
            {editing && (
              <button type="button" className="btn" onClick={resetForm}>
                Annuler
              </button>
            )}
          </p>
        </form>

        <div className="card">
          <h3>Mes produits ({products.length})</h3>
          <table>
            <thead>
              <tr>
                <th>Titre</th>
                <th>Prix</th>
                <th>Stock</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>{p.title}</td>
                  <td>{p.price}</td>
                  <td>{p.stock}</td>
                  <td>
                    <button type="button" className="btn" onClick={() => startEdit(p)}>
                      Éditer
                    </button>{' '}
                    <button type="button" className="btn" onClick={() => removeProduct(p.id)}>
                      X
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <h3 style={{ marginTop: '2rem' }}>Commandes reçues</h3>
      {!orders.length ? (
        <p className="muted">Aucune commande pour vos produits.</p>
      ) : (
        <table className="card">
          <thead>
            <tr>
              <th>Commande</th>
              <th>Client</th>
              <th>Total</th>
              <th>Statut</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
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
      )}
    </div>
  );
}
