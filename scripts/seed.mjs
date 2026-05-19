/**
 * Seed le projet avec des comptes, catégories et produits de démo.
 * Usage : node scripts/seed.mjs
 * Pré-requis : tous les microservices + la passerelle doivent tourner (npm run dev).
 */
const BASE = process.env.BASE || 'http://localhost:8080';

async function http(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new Error(
      `${method} ${path} — connexion impossible (${e.message}). Lancez \`npm run dev\` ou \`npm run dev:kafka\` dans marketplace-microservices.`
    );
  }
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

async function register(payload) {
  const r = await http('POST', '/auth/register', payload);
  if (r.ok) return r.data;
  const err = typeof r.data === 'object' ? r.data?.error || '' : String(r.data || '');
  if (r.status === 409 || /UNIQUE|déjà utilisé|déjà pris/i.test(err)) {
    console.log('  ✓', payload.email, '(déjà présent)');
    return { existing: true, email: payload.email };
  }
  throw new Error(`register ${payload.email}: ${JSON.stringify(r.data)}`);
}

async function login(email, password) {
  const r = await http('POST', '/auth/login', { email, password });
  if (!r.ok) throw new Error(`login ${email}: ${JSON.stringify(r.data)}`);
  return r.data;
}

async function ensureCategory(name, token) {
  const r = await http('POST', '/categories', { name }, token);
  return r.ok || r.status === 409;
}

async function ensureProduct(p, token) {
  const list = await http('GET', `/products?sellerId=${encodeURIComponent(p.sellerId)}`);
  const arr = Array.isArray(list.data) ? list.data : [];
  if (arr.some((it) => it.title === p.title)) return { existing: true, title: p.title };
  const r = await http('POST', '/products', p, token);
  if (!r.ok) throw new Error(`produit ${p.title}: ${JSON.stringify(r.data)}`);
  return r.data;
}

async function main() {
  console.log('--> Health gateway');
  const h = await http('GET', '/health');
  if (!h.ok) throw new Error('Gateway injoignable (lance `npm run dev`).');

  console.log('--> Comptes de démo');
  await register({ username: 'admin', email: 'admin@local.test', password: 'admin123', role: 'admin' });
  await register({ username: 'seller1', email: 'seller@local.test', password: 'seller123', role: 'seller' });
  await register({ username: 'client1', email: 'client@local.test', password: 'client123', role: 'client' });

  const admin = await login('admin@local.test', 'admin123');
  const seller = await login('seller@local.test', 'seller123');

  console.log('--> Catégories');
  for (const c of ['Électronique', 'Maison', 'Sport', 'Livres', 'Mode']) {
    await ensureCategory(c, admin.token);
  }

  console.log('--> Produits');
  const products = [
    {
      title: 'Laptop Pro 14"',
      description: 'Ordinateur portable 16 Go RAM, 512 Go SSD',
      price: 2899,
      stock: 8,
      category: 'Électronique',
      sellerId: seller.userId,
    },
    {
      title: 'Casque Bluetooth',
      description: 'Réduction de bruit active, autonomie 30h',
      price: 199,
      stock: 25,
      category: 'Électronique',
      sellerId: seller.userId,
    },
    {
      title: 'Cafetière Italienne',
      description: 'Inox 6 tasses, induction compatible',
      price: 49,
      stock: 40,
      category: 'Maison',
      sellerId: seller.userId,
    },
    {
      title: 'Vélo de Ville',
      description: '7 vitesses, cadre aluminium',
      price: 899,
      stock: 5,
      category: 'Sport',
      sellerId: seller.userId,
    },
    {
      title: 'Roman Best-Seller',
      description: 'Couverture rigide, 380 pages',
      price: 24,
      stock: 60,
      category: 'Livres',
      sellerId: seller.userId,
    },
  ];
  for (const p of products) {
    const r = await ensureProduct(p, seller.token);
    console.log('  ✓', p.title, r.existing ? '(déjà présent)' : '(créé)');
  }

  console.log('\nTermine. Comptes :');
  console.log('  admin   admin@local.test  / admin123');
  console.log('  seller  seller@local.test / seller123');
  console.log('  client  client@local.test / client123');
}

main().catch((e) => {
  console.error('ERREUR:', e.message);
  process.exit(1);
});
