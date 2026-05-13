/**
 * Smoke tests bout-en-bout. Vérifie que toute la chaîne fonctionne :
 *  - health passerelle
 *  - register/login
 *  - création produit (vendeur)
 *  - ajout panier + commande (décrément de stock via gRPC depuis order-service)
 *  - historique paiements
 *  - GraphQL : products + myOrders
 *  - notifications REST
 *
 * Pré-requis : `npm run dev` doit tourner. Idéalement `npm run seed` aussi.
 * Usage : node scripts/smoke-test.mjs
 */
const BASE = process.env.BASE || 'http://localhost:8080';
let passed = 0;
let failed = 0;

function eq(actual, expected, label) {
  if (actual === expected) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ ${label} — attendu=${expected} reçu=${actual}`);
    failed++;
  }
}
function ok(cond, label) {
  eq(!!cond, true, label);
}

async function http(method, path, body, token) {
  const headers = {};
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, body });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

async function ensureRegister(payload) {
  const r = await http('POST', '/auth/register', payload);
  if (r.ok || r.status === 409) return true;
  throw new Error(`register échoué (${r.status}): ${JSON.stringify(r.data)}`);
}
async function login(email, password) {
  const r = await http('POST', '/auth/login', { email, password });
  if (!r.ok) throw new Error(`login échoué pour ${email}: ${JSON.stringify(r.data)}`);
  return r.data;
}

async function main() {
  console.log('--- Smoke tests Marketplace ---');

  console.log('\n[Health]');
  const h = await http('GET', '/health');
  eq(h.status, 200, 'GET /health');
  ok(h.data?.ok, '/health.ok = true');

  console.log('\n[Auth]');
  await ensureRegister({ username: 'smoke', email: 'smoke@local.test', password: 'smoke123', role: 'client' });
  await ensureRegister({ username: 'smokeseller', email: 'smokeseller@local.test', password: 'smoke123', role: 'seller' });
  const client = await login('smoke@local.test', 'smoke123');
  const seller = await login('smokeseller@local.test', 'smoke123');
  ok(client.token, 'client login token');
  eq(client.role, 'client', 'client role');
  eq(seller.role, 'seller', 'seller role');

  console.log('\n[Produit (création vendeur)]');
  const cat = await http('POST', '/categories', { name: 'Smoke' }, client.token);
  ok(cat.ok || cat.status === 409, 'POST /categories (créé ou existant)');
  const prod = await http('POST', '/products', {
    title: `Test ${Date.now()}`,
    description: 'smoke',
    price: 10,
    stock: 3,
    category: 'Smoke',
    sellerId: seller.userId,
  });
  eq(prod.status, 201, 'POST /products = 201');
  const productId = prod.data.id;
  ok(productId, 'product.id renvoyé');

  console.log('\n[Panier + commande (avec décrément de stock)]');
  await http('DELETE', `/cart/${client.userId}`);
  const addCart = await http('POST', `/cart/${client.userId}/items`, {
    productId,
    quantity: 2,
    unitPrice: 10,
  });
  ok(addCart.ok, 'POST /cart/items');
  const order = await http('POST', '/orders', { userId: client.userId, fromCart: true });
  eq(order.status, 201, 'POST /orders = 201');
  ok(order.data.id, 'order.id renvoyé');
  eq(order.data.total, 20, 'total commande = 20');

  const after = await http('GET', `/products/${productId}`);
  eq(after.data.stock, 1, 'stock décrémenté à 1 via gRPC');

  console.log('\n[Commande hors stock (doit échouer)]');
  const overflow = await http('POST', '/orders', {
    userId: client.userId,
    fromCart: false,
    items: [{ productId, quantity: 999, unitPrice: 10 }],
  });
  eq(overflow.status, 409, 'POST /orders stock insuffisant = 409');
  const stillSame = await http('GET', `/products/${productId}`);
  eq(stillSame.data.stock, 1, 'stock inchangé après rollback');

  console.log('\n[Historique]');
  const orders = await http('GET', `/orders?userId=${client.userId}`);
  ok(Array.isArray(orders.data) && orders.data.length >= 1, '/orders liste');

  console.log('\n[GraphQL]');
  const gqlProducts = await http('POST', '/graphql', {
    query: '{ products { id title price stock } }',
  });
  ok(Array.isArray(gqlProducts.data?.data?.products), 'GraphQL products');

  const gqlMyOrders = await http('POST', '/graphql', {
    query: '{ myOrders { id total status } }',
  }, client.token);
  ok(Array.isArray(gqlMyOrders.data?.data?.myOrders), 'GraphQL myOrders (avec Bearer)');

  console.log('\n[Notifications REST]');
  const notifGet = await http('GET', '/notifications?limit=5');
  ok(Array.isArray(notifGet.data), 'GET /notifications est un tableau');

  console.log(`\nRésultat : ${passed} OK / ${failed} KO`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error('ERREUR FATALE:', e.message);
  process.exit(1);
});
