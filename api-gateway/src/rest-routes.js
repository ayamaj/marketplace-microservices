import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import {
  authClient,
  productClient,
  orderClient,
  cartClient,
  paymentClient,
  notificationClient,
  grpcCall,
  mapGrpcProduct,
  mapGrpcOrder,
  mapGrpcPayment,
  mapGrpcNotification,
  parseCartItems,
} from './grpc-clients.js';
import { sendNotification, normalizeEmail, fetchNotifications } from '../../shared/notify.mjs';
import { resolveUserEmail } from '../../shared/user-email.mjs';

const AUTH_URL = process.env.AUTH_URL || 'http://localhost:3001';
const PRODUCT_URL = process.env.PRODUCT_URL || 'http://localhost:3002';
const PAYMENT_URL = process.env.PAYMENT_URL || 'http://localhost:3004';
const NOTIFICATION_URL = process.env.NOTIFICATION_URL || 'http://localhost:3005';

/** Notifications du compte + anciennes mal adressées (ex. client@localhost) liées par userId / commande. */
async function notificationsForUser({ userId, email, limit }) {
  const recipient = normalizeEmail(email);
  let list = [];
  try {
    list = await fetchNotifications(recipient, limit);
  } catch {
    const r = await grpcCall(notificationClient, 'ListNotifications', {
      limit,
      recipient_email: recipient,
    });
    list = (r.entries || []).map(mapGrpcNotification);
  }
  const byId = new Map((list || []).map((n) => [n.id, n]));

  let orderIds = new Set();
  if (userId) {
    try {
      const orders = await grpcCall(orderClient, 'ListOrders', { user_id: userId });
      orderIds = new Set((orders.orders || []).map((o) => o.id).filter(Boolean));
    } catch {
      /* */
    }
  }

  const resAll = await fetch(`${NOTIFICATION_URL}/notifications?limit=${Math.max(limit, 120)}`);
  if (resAll.ok) {
    const all = await resAll.json();
    for (const n of all) {
      if (byId.has(n.id)) continue;
      const r = String(n.recipient || '').toLowerCase();
      const pUid = n.payload?.userId || n.payload?.user_id;
      const oid = n.payload?.orderId || n.payload?.order_id;
      if (
        (recipient && r === recipient) ||
        (userId && pUid && pUid === userId) ||
        (oid && orderIds.has(oid))
      ) {
        byId.set(n.id, n);
      }
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, limit);
}

/** Création / mise à jour produit via REST (JSON + multipart) — évite corps vide après express.json(). */
function productWriteProxy() {
  return createProxyMiddleware({
    target: PRODUCT_URL,
    changeOrigin: true,
    on: {
      proxyReq: (proxyReq, req) => {
        const ct = req.headers['content-type'] || '';
        if (ct.includes('multipart/form-data')) return;
        if (req.user?.role === 'seller' && req.body && typeof req.body === 'object') {
          req.body.sellerId = req.user.sub;
        }
        fixRequestBody(proxyReq, req);
      },
    },
  });
}

/** Proxy HTTP réservé aux routes sans contrat gRPC (catégories, uploads, profil auth, facture). */
function legacyProxy(target, prefixes) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathFilter: (path) => prefixes.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`)),
  });
}

export function mountRestRoutes(app, { authMiddleware, adminOnly }) {
  // —— Auth (gRPC) ——
  app.post('/auth/register', async (req, res) => {
    try {
      const { username, email, password, role = 'client' } = req.body || {};
      const r = await grpcCall(authClient, 'Register', { username, email, password, role });
      if (!r.success) {
        const msg = r.message || 'Inscription échouée';
        const isDuplicate =
          /déjà utilisé|déjà pris|UNIQUE/i.test(msg);
        return res.status(isDuplicate ? 409 : 400).json({ error: msg });
      }
      const roleNorm = role || 'client';
      await sendNotification(
        'account.created',
        { userId: r.user_id, email: normalizeEmail(email), role: roleNorm },
        email
      );
      res.status(201).json({
        id: r.user_id,
        username,
        email,
        role: roleNorm,
        message: 'Compte créé',
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body || {};
      const r = await grpcCall(authClient, 'Login', { email, password });
      if (!r.success) return res.status(401).json({ error: 'Identifiants invalides' });
      res.json({ token: r.token, role: r.role, userId: r.user_id, email });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.use(legacyProxy(AUTH_URL, ['/auth/profile', '/auth/users', '/auth/user']));

  // —— Produits (gRPC) ——
  app.get('/products', async (req, res) => {
    try {
      const r = await grpcCall(productClient, 'ListProducts', {
        search: req.query.q || req.query.search || '',
        category: req.query.category || '',
        seller_id: req.query.sellerId || req.query.seller_id || '',
      });
      res.json((r.products || []).map(mapGrpcProduct).filter(Boolean));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/products/search', async (req, res) => {
    try {
      const r = await grpcCall(productClient, 'ListProducts', {
        search: req.query.q || '',
        category: '',
      });
      res.json((r.products || []).map(mapGrpcProduct).filter(Boolean));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/products/:id', async (req, res) => {
    try {
      const r = await grpcCall(productClient, 'GetProduct', { id: req.params.id });
      const p = mapGrpcProduct(r);
      if (!p) return res.status(404).json({ error: 'Produit introuvable' });
      res.json(p);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  const productWrite = productWriteProxy();
  app.post('/products', authMiddleware, productWrite);
  app.put('/products/:id', authMiddleware, productWrite);

  app.delete('/products/:id', authMiddleware, async (req, res) => {
    try {
      const r = await grpcCall(productClient, 'DeleteProduct', { id: req.params.id });
      if (!r.success) return res.status(404).json({ error: r.message });
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/products/:id/stock', authMiddleware, async (req, res) => {
    try {
      const delta = Number(req.body?.delta ?? req.body?.quantity_delta ?? 0);
      const r = await grpcCall(productClient, 'UpdateStock', { id: req.params.id, quantity_delta: delta });
      if (!r.success) return res.status(409).json({ error: r.message });
      res.json({ id: req.params.id, stock: r.stock });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Catégories — forward REST direct (évite blocage du proxy après express.json())
  app.get('/categories', async (_req, res) => {
    try {
      const r = await fetch(`${PRODUCT_URL}/categories`);
      const data = await r.json();
      res.status(r.status).json(data);
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  });

  app.post('/categories', async (req, res) => {
    try {
      const r = await fetch(`${PRODUCT_URL}/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body || {}),
      });
      const data = await r.json();
      res.status(r.status).json(data);
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  });

  app.put('/categories/:id', async (req, res) => {
    try {
      const r = await fetch(`${PRODUCT_URL}/categories/${req.params.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body || {}),
      });
      const data = await r.json();
      res.status(r.status).json(data);
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  });

  app.delete('/categories/:id', async (req, res) => {
    try {
      const r = await fetch(`${PRODUCT_URL}/categories/${req.params.id}`, { method: 'DELETE' });
      const data = await r.json();
      res.status(r.status).json(data);
    } catch (e) {
      res.status(502).json({ error: e.message });
    }
  });

  app.use(legacyProxy(PRODUCT_URL, ['/uploads']));

  // —— Panier (gRPC CartService) ——
  app.get('/cart/:userId', async (req, res) => {
    try {
      const r = await grpcCall(cartClient, 'GetCart', { user_id: req.params.userId });
      res.json({ userId: req.params.userId, items: parseCartItems(r.items_json) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/cart/:userId/items', async (req, res) => {
    try {
      const { productId, quantity, unitPrice } = req.body || {};
      const r = await grpcCall(cartClient, 'AddItem', {
        user_id: req.params.userId,
        product_id: productId,
        quantity,
        unit_price: unitPrice,
      });
      if (!r.success) return res.status(400).json({ error: r.message });
      res.json({ items: parseCartItems(r.items_json) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put('/cart/:userId/items/:productId', async (req, res) => {
    try {
      const r = await grpcCall(cartClient, 'UpdateItem', {
        user_id: req.params.userId,
        product_id: req.params.productId,
        quantity: req.body?.quantity,
      });
      if (!r.success) return res.status(400).json({ error: r.message });
      res.json({ items: parseCartItems(r.items_json) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/cart/:userId/items/:productId', async (req, res) => {
    try {
      const r = await grpcCall(cartClient, 'RemoveItem', {
        user_id: req.params.userId,
        product_id: req.params.productId,
      });
      res.json({ items: parseCartItems(r.items_json) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/cart/:userId', async (req, res) => {
    try {
      const r = await grpcCall(cartClient, 'ClearCart', { user_id: req.params.userId });
      res.json({ items: parseCartItems(r.items_json) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // —— Commandes (gRPC) ——
  app.post('/orders', authMiddleware, async (req, res) => {
    try {
      const { userId, userEmail, fromCart = true, items: bodyItems } = req.body || {};
      const uid = userId || req.user.sub;
      let items = bodyItems;
      if (fromCart) {
        const cart = await grpcCall(cartClient, 'GetCart', { user_id: uid });
        items = parseCartItems(cart.items_json);
        if (!items.length) return res.status(400).json({ error: 'Panier vide' });
      }
      const grpcItems = (items || []).map((i) => ({
        product_id: i.productId,
        quantity: i.quantity,
        unit_price: i.unitPrice,
      }));
      const email = await resolveUserEmail(uid, userEmail || req.user.email || '');
      if (!email) return res.status(400).json({ error: 'Email utilisateur introuvable' });
      const r = await grpcCall(orderClient, 'CreateOrder', {
        user_id: uid,
        items: grpcItems,
        user_email: email,
      });
      if (!r.success) return res.status(409).json({ error: r.message });
      if (fromCart) await grpcCall(cartClient, 'ClearCart', { user_id: uid }).catch(() => {});
      const order = mapGrpcOrder(r);
      const orderPayload = {
        orderId: order.id,
        userId: uid,
        userEmail: email,
        total: order.total,
        items: order.items,
      };
      await sendNotification('order.created', orderPayload, email);
      try {
        await fetch(`${PAYMENT_URL}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.id,
            amount: order.total,
            paymentMethod: 'auto',
            userEmail: email,
            userId: uid,
          }),
        });
      } catch (payErr) {
        console.warn('[gateway] paiement auto:', payErr.message);
      }
      res.status(201).json(order);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/orders', authMiddleware, async (req, res) => {
    try {
      const userId = req.query.userId || req.user.sub;
      const r = await grpcCall(orderClient, 'ListOrders', { user_id: userId });
      res.json((r.orders || []).map(mapGrpcOrder).filter(Boolean));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/orders/:id', authMiddleware, async (req, res) => {
    try {
      const r = await grpcCall(orderClient, 'GetOrder', { id: req.params.id });
      const o = mapGrpcOrder(r);
      if (!o) return res.status(404).json({ error: 'Commande introuvable' });
      if (req.user.role !== 'admin' && o.userId !== req.user.sub) {
        return res.status(403).json({ error: 'Accès interdit' });
      }
      res.json(o);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put('/orders/:id', authMiddleware, async (req, res) => {
    try {
      const r = await grpcCall(orderClient, 'UpdateOrder', {
        id: req.params.id,
        status: req.body?.status,
      });
      const o = mapGrpcOrder(r);
      if (!o) return res.status(404).json({ error: 'Commande introuvable' });
      res.json(o);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/orders/:id', authMiddleware, adminOnly, async (req, res) => {
    const ORDER_URL = process.env.ORDER_URL || 'http://localhost:3003';
    try {
      const r = await fetch(`${ORDER_URL}/orders/${req.params.id}`, { method: 'DELETE' });
      const j = await r.json().catch(() => ({}));
      res.status(r.status).json(j);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // —— Paiements (gRPC) ——
  app.post('/payments', authMiddleware, async (req, res) => {
    try {
      const { orderId, amount, paymentMethod } = req.body || {};
      const r = await grpcCall(paymentClient, 'ProcessPayment', {
        order_id: orderId,
        amount,
        payment_method: paymentMethod || 'card',
        user_email: String(req.user.email || req.body?.userEmail || '').toLowerCase(),
      });
      if (!r.success) return res.status(400).json({ error: r.message });
      res.status(201).json(mapGrpcPayment(r));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/payments/history', authMiddleware, async (_req, res) => {
    try {
      const r = await grpcCall(paymentClient, 'ListHistory', { limit: 100 });
      res.json((r.payments || []).map(mapGrpcPayment).filter(Boolean));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/payments/:id', authMiddleware, async (req, res) => {
    try {
      const r = await grpcCall(paymentClient, 'GetPayment', { id: req.params.id });
      const p = mapGrpcPayment(r);
      if (!p) return res.status(404).json({ error: 'Paiement introuvable' });
      res.json(p);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(
    '/payments/:id/invoice',
    createProxyMiddleware({ target: PAYMENT_URL, changeOrigin: true })
  );

  // —— Notifications (REST direct — plus fiable que gRPC seul) ——
  app.get('/notifications', authMiddleware, async (req, res) => {
    try {
      const wantAll = req.user.role === 'admin' && req.query.all === 'true';
      const limit = Number(req.query.limit) || 50;
      let list = [];
      if (wantAll) {
        const resAll = await fetch(`${NOTIFICATION_URL}/notifications?limit=${limit}`);
        if (resAll.ok) list = await resAll.json();
      } else {
        const email =
          req.query.recipient ||
          req.user.email ||
          (await resolveUserEmail(req.user.sub, ''));
        if (!email || normalizeEmail(email) === 'system@localhost') {
          return res.json([]);
        }
        list = await notificationsForUser({
          userId: req.user.sub,
          email,
          limit,
        });
      }
      if (!Array.isArray(list)) list = [];
      res.json(list);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/notifications', async (req, res) => {
    try {
      const { type, payload, recipient } = req.body || {};
      const r = await grpcCall(notificationClient, 'SendNotification', {
        type,
        payload_json: JSON.stringify(payload || {}),
        recipient_email: recipient || 'system@localhost',
      });
      if (!r.success) return res.status(400).json({ error: r.message });
      res.status(201).json({ id: r.id, type, recipient, createdAt: new Date().toISOString() });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
}
