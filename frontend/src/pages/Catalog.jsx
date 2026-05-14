import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

function productInitial(title = '') {
  return title.trim().charAt(0).toUpperCase() || '?';
}

function stockBadge(stock) {
  if (stock <= 0) return <span className="badge badge-danger">Rupture</span>;
  if (stock < 5) return <span className="badge badge-warn">Stock faible · {stock}</span>;
  return <span className="badge badge-success">En stock · {stock}</span>;
}

export default function Catalog() {
  const [products, setProducts] = useState([]);
  const [cats, setCats] = useState([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function loadCats() {
    try {
      const c = await api('/categories');
      setCats(c);
    } catch {
      /* ignore */
    }
  }

  async function load() {
    setErr('');
    setLoading(true);
    try {
      let path;
      if (q.trim()) {
        path = `/products/search?q=${encodeURIComponent(q.trim())}`;
      } else if (cat) {
        path = `/products?category=${encodeURIComponent(cat)}`;
      } else {
        path = '/products';
      }
      const data = await api(path);
      setProducts(Array.isArray(data) ? data : []);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCats();
    load();
  }, []);

  useEffect(() => {
    load();
  }, [cat]);

  return (
    <div>
      <div className="section-header">
        <div>
          <h2 className="section-title">Catalogue</h2>
          <p className="section-sub">
            Parcourez les produits disponibles, filtrez par catégorie ou recherchez par mot-clé.
          </p>
        </div>
        <span className="badge badge-primary">
          {products.length} {products.length > 1 ? 'produits' : 'produit'}
        </span>
      </div>

      <div className="toolbar">
        <input
          placeholder="🔍  Rechercher un produit…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
        />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes catégories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-primary" onClick={load} disabled={loading}>
          {loading ? 'Recherche…' : 'Rechercher'}
        </button>
      </div>

      {err && <div className="alert err">{err}</div>}

      {!loading && !products.length ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🛍️</div>
          <h3 style={{ margin: 0 }}>Aucun produit trouvé</h3>
          <p className="muted" style={{ marginTop: '0.5rem' }}>
            Essayez d'élargir vos critères de recherche.
          </p>
        </div>
      ) : (
        <div className="grid">
          {products.map((p) => (
            <Link key={p.id} to={`/product/${p.id}`} className="product-card">
              <div className="product-thumb" aria-hidden="true">
                {productInitial(p.title)}
              </div>
              <div className="product-body">
                <div className="product-cat">{p.category}</div>
                <h3 className="product-title">{p.title}</h3>
                <div>{stockBadge(p.stock)}</div>
                <div className="product-price">
                  <div>
                    <span className="price">{Number(p.price).toFixed(2)}</span>
                    <span className="currency">TND</span>
                  </div>
                  <span className="btn btn-sm btn-primary">Voir →</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
