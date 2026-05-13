import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';

export default function Catalog() {
  const [products, setProducts] = useState([]);
  const [cats, setCats] = useState([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [err, setErr] = useState('');

  async function loadCats() {
    try {
      const c = await api('/categories');
      setCats(c);
    } catch {
      /* */
    }
  }

  async function load() {
    setErr('');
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
      <h2>Catalogue</h2>
      <div className="row" style={{ marginBottom: '1rem' }}>
        <input placeholder="Recherche" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Toutes catégories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-primary" onClick={load}>
          Rechercher
        </button>
      </div>
      {err && <div className="alert err">{err}</div>}
      <div className="grid">
        {products.map((p) => (
          <div key={p.id} className="card">
            <div className="muted">{p.category}</div>
            <strong>{p.title}</strong>
            <div className="muted" style={{ marginTop: '0.35rem' }}>
              {p.price} TND · stock {p.stock}
            </div>
            <div className="row" style={{ marginTop: '0.6rem' }}>
              <Link className="btn" to={`/product/${p.id}`}>
                Détails
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
