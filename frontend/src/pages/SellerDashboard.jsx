import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

function productInitial(title = '') {
  return title.trim().charAt(0).toUpperCase() || '?';
}

function productImageUrl(image) {
  if (!image) return null;
  return image.startsWith('http') ? image : `/api${image}`;
}

function statusBadge(status) {
  const map = {
    paid: 'badge-success',
    pending_payment: 'badge-warn',
    pending: 'badge-warn',
    created: 'badge-primary',
    cancelled: 'badge-danger',
    failed: 'badge-danger',
  };
  const labels = {
    paid: 'Payée',
    pending_payment: 'En attente',
    pending: 'En attente',
    created: 'Créée',
    cancelled: 'Annulée',
    failed: 'Échouée',
  };
  return (
    <span className={`badge ${map[status] || ''}`}>{labels[status] || status}</span>
  );
}

function stockBadge(stock) {
  if (stock <= 0) return <span className="badge badge-danger">Rupture</span>;
  if (stock <= 5) return <span className="badge badge-warn">Stock faible · {stock}</span>;
  return <span className="badge badge-success">En stock · {stock}</span>;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function load() {
    if (!profile) return;
    setErr('');
    setLoading(true);
    try {
      const [plist, clist, allOrders] = await Promise.all([
        api(`/products?sellerId=${encodeURIComponent(profile.id)}`),
        api('/categories'),
        api('/orders'),
      ]);
      setProducts(Array.isArray(plist) ? plist : []);
      setCats(Array.isArray(clist) ? clist : []);
      if (!form.category && clist[0]) {
        setForm((f) => ({ ...f, category: clist[0].name }));
      }
      const productIds = new Set(plist.map((p) => p.id));
      const mine = (allOrders || []).filter((o) =>
        (o.items || []).some((i) => productIds.has(i.productId))
      );
      setOrders(mine);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch(() => {});
  }, [profile?.id]);

  const stats = useMemo(() => {
    const revenue = orders
      .filter((o) => o.status === 'paid')
      .reduce((s, o) => s + Number(o.total || 0), 0);
    const lowStock = products.filter((p) => p.stock > 0 && p.stock <= 5).length;
    const outOfStock = products.filter((p) => p.stock <= 0).length;
    return {
      products: products.length,
      orders: orders.length,
      revenue,
      lowStock,
      outOfStock,
    };
  }, [products, orders]);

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
    if (!form.category) {
      setErr('Choisissez une catégorie.');
      return;
    }
    const sellerId = profile.id;
    if (!sellerId) {
      setErr('Profil vendeur incomplet — reconnectez-vous.');
      return;
    }
    setSaving(true);
    try {
      const hasFile = form.image && typeof form.image !== 'string';
      let body;
      if (hasFile) {
        body = new FormData();
        body.append('title', form.title.trim());
        body.append('description', (form.description || '').trim());
        body.append('price', String(Number(form.price)));
        body.append('stock', String(Number(form.stock) || 0));
        body.append('category', form.category);
        body.append('sellerId', sellerId);
        body.append('image', form.image);
      } else {
        body = {
          title: form.title.trim(),
          description: (form.description || '').trim(),
          price: Number(form.price),
          stock: Number(form.stock) || 0,
          category: form.category,
          sellerId,
        };
      }
      if (editing) {
        await api(`/products/${editing}`, { method: 'PUT', body });
      } else {
        await api('/products', { method: 'POST', body });
      }
      resetForm();
      await load();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setSaving(false);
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    return (
      <div className="card seller-access-denied">
        <div className="seller-access-icon" aria-hidden="true">
          🏪
        </div>
        <h3>Espace vendeur</h3>
        <p className="muted">Cette page est réservée aux comptes vendeur.</p>
        <Link to="/login" className="btn btn-primary">
          Se connecter
        </Link>
      </div>
    );
  }

  return (
    <div className="seller-dashboard">
      <header className="section-header">
        <div>
          <p className="hero-tag" style={{ marginBottom: '0.5rem' }}>
            Espace professionnel
          </p>
          <h2 className="section-title">Dashboard vendeur</h2>
          <p className="section-sub">
            Gérez votre catalogue, suivez les stocks et consultez les commandes reçues.
          </p>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={load} disabled={loading}>
            ↻ Actualiser
          </button>
          <span className="badge badge-primary">{profile.username || profile.email}</span>
        </div>
      </header>

      {err && <div className="alert err" role="alert">{err}</div>}

      <section className="seller-stats" aria-label="Statistiques">
        <article className="seller-stat-card">
          <span className="seller-stat-icon" aria-hidden="true">
            📦
          </span>
          <div>
            <p className="seller-stat-label">Produits actifs</p>
            <p className="seller-stat-value">{stats.products}</p>
          </div>
        </article>
        <article className="seller-stat-card">
          <span className="seller-stat-icon" aria-hidden="true">
            🛒
          </span>
          <div>
            <p className="seller-stat-label">Commandes reçues</p>
            <p className="seller-stat-value">{stats.orders}</p>
          </div>
        </article>
        <article className="seller-stat-card">
          <span className="seller-stat-icon" aria-hidden="true">
            💰
          </span>
          <div>
            <p className="seller-stat-label">Chiffre (payées)</p>
            <p className="seller-stat-value">{stats.revenue.toFixed(2)} TND</p>
          </div>
        </article>
        <article className="seller-stat-card seller-stat-card-warn">
          <span className="seller-stat-icon" aria-hidden="true">
            ⚠️
          </span>
          <div>
            <p className="seller-stat-label">Alertes stock</p>
            <p className="seller-stat-value">
              {stats.lowStock} faible · {stats.outOfStock} rupture
            </p>
          </div>
        </article>
      </section>

      <div className="seller-layout">
        <aside className="seller-panel">
          <form className="card seller-form" onSubmit={submitProduct}>
            <div className="seller-form-head">
              <h3>{editing ? 'Modifier le produit' : 'Nouveau produit'}</h3>
              {editing && (
                <span className="badge badge-primary">Édition</span>
              )}
            </div>

            <div className="field">
              <label htmlFor="seller-title">Titre</label>
              <input
                id="seller-title"
                placeholder="Ex. Casque Bluetooth Pro"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="seller-desc">Description</label>
              <textarea
                id="seller-desc"
                placeholder="Décrivez votre produit…"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={4}
              />
            </div>

            <div className="seller-form-row">
              <div className="field">
                <label htmlFor="seller-price">Prix (TND)</label>
                <input
                  id="seller-price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="seller-stock">Stock</label>
                <input
                  id="seller-stock"
                  type="number"
                  min="0"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="seller-cat">Catégorie</label>
              <select
                id="seller-cat"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {cats.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="seller-image">Image (optionnel)</label>
              <div className="seller-file-zone">
                <input
                  id="seller-image"
                  type="file"
                  accept="image/*"
                  onChange={(e) => setForm({ ...form, image: e.target.files?.[0] || null })}
                />
                <p className="muted seller-file-hint">
                  {form.image instanceof File
                    ? form.image.name
                    : 'PNG, JPG — glissez ou cliquez pour choisir'}
                </p>
              </div>
            </div>

            <div className="seller-form-actions">
              <button className="btn btn-primary btn-block" type="submit" disabled={saving}>
                {saving ? 'Enregistrement…' : editing ? 'Mettre à jour' : 'Publier le produit'}
              </button>
              {editing && (
                <button type="button" className="btn btn-block" onClick={resetForm}>
                  Annuler
                </button>
              )}
            </div>
          </form>
        </aside>

        <section className="seller-main">
          <div className="seller-section-head">
            <h3>Mes produits</h3>
            <span className="badge badge-primary">{products.length}</span>
          </div>

          {loading ? (
            <div className="card seller-empty">
              <p className="muted">Chargement du catalogue…</p>
            </div>
          ) : !products.length ? (
            <div className="card seller-empty">
              <div className="seller-empty-icon" aria-hidden="true">
                🏷️
              </div>
              <h4>Aucun produit publié</h4>
              <p className="muted">Utilisez le formulaire pour ajouter votre premier article.</p>
            </div>
          ) : (
            <ul className="seller-product-list">
              {products.map((p) => {
                const img = productImageUrl(p.image);
                return (
                  <li key={p.id} className="seller-product-item card">
                    <div className="seller-product-thumb">
                      {img ? (
                        <img src={img} alt="" />
                      ) : (
                        <span aria-hidden="true">{productInitial(p.title)}</span>
                      )}
                    </div>
                    <div className="seller-product-body">
                      <div className="seller-product-meta">
                        <span className="product-cat">{p.category}</span>
                        {stockBadge(p.stock)}
                      </div>
                      <h4 className="seller-product-title">{p.title}</h4>
                      {p.description && (
                        <p className="muted seller-product-desc">{p.description}</p>
                      )}
                      <p className="seller-product-price">
                        <strong>{Number(p.price).toFixed(2)}</strong>
                        <span className="currency"> TND</span>
                      </p>
                    </div>
                    <div className="seller-product-actions">
                      <Link to={`/product/${p.id}`} className="btn btn-sm">
                        Voir
                      </Link>
                      <button type="button" className="btn btn-sm" onClick={() => startEdit(p)}>
                        Éditer
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => removeProduct(p.id)}
                      >
                        Supprimer
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <hr className="divider" />

          <div className="seller-section-head">
            <h3>Commandes reçues</h3>
            <span className="badge badge-primary">{orders.length}</span>
          </div>

          {!orders.length ? (
            <div className="card seller-empty">
              <div className="seller-empty-icon" aria-hidden="true">
                📋
              </div>
              <h4>Aucune commande</h4>
              <p className="muted">Les achats contenant vos produits apparaîtront ici.</p>
            </div>
          ) : (
            <div className="seller-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Commande</th>
                    <th>Articles</th>
                    <th>Total</th>
                    <th>Statut</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => {
                    const myItems = (o.items || []).filter((i) =>
                      products.some((p) => p.id === i.productId)
                    );
                    return (
                      <tr key={o.id}>
                        <td>
                          <code className="seller-order-id">{o.id.slice(0, 8)}…</code>
                        </td>
                        <td>
                          <ul className="seller-order-items">
                            {myItems.map((i) => {
                              const prod = products.find((p) => p.id === i.productId);
                              return (
                                <li key={i.productId}>
                                  {prod?.title || i.productId.slice(0, 8)}
                                  <span className="muted"> × {i.quantity}</span>
                                </li>
                              );
                            })}
                          </ul>
                        </td>
                        <td style={{ fontWeight: 700 }}>{Number(o.total).toFixed(2)} TND</td>
                        <td>{statusBadge(o.status)}</td>
                        <td className="muted" style={{ fontSize: '0.85rem' }}>
                          {formatDate(o.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
