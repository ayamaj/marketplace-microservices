import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { createKafka, logKafkaMode, ensureKafkaTopics } from '../../shared/kafka.mjs';
import { sendNotification, normalizeEmail } from '../../shared/notify.mjs';
import { resolveUserEmail } from '../../shared/user-email.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_DIR = path.join(__dirname, '../../proto');
const PROTO_PATH = path.join(PROTO_DIR, 'order.proto');
const PRODUCT_PROTO_PATH = path.join(PROTO_DIR, 'product.proto');
const DB_PATH = process.env.ORDER_DB_PATH || path.join(__dirname, '../data/orders.db');
const REST_PORT = Number(process.env.PORT || 3003);
const GRPC_PORT = process.env.GRPC_PORT || '50053';
const GRPC_PRODUCT = process.env.GRPC_PRODUCT || 'localhost:50052';
const PAYMENT_URL = process.env.PAYMENT_URL || 'http://localhost:3004';

async function triggerPaymentRest({ orderId, amount, userEmail, userId }) {
  try {
    await fetch(`${PAYMENT_URL}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, amount, paymentMethod: 'rest-auto', userEmail, userId }),
    });
  } catch {
    /* paiement optionnel si service down */
  }
}

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS carts (
    user_id TEXT PRIMARY KEY,
    items_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    items_json TEXT NOT NULL,
    total REAL NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const kafka = createKafka('order-service');
const producer = kafka?.producer();
const consumer = kafka?.consumer({ groupId: 'order-service-events' });
let producerReady = false;

const productPackageDef = protoLoader.loadSync(PRODUCT_PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const productProto = grpc.loadPackageDefinition(productPackageDef).product;
const productClient = new productProto.ProductService(
  GRPC_PRODUCT,
  grpc.credentials.createInsecure()
);

function updateStockGrpc(productId, delta) {
  return new Promise((resolve) => {
    productClient.UpdateStock({ id: productId, quantity_delta: delta }, (err, res) => {
      if (err) return resolve({ success: false, message: err.message });
      resolve(res);
    });
  });
}

async function ensureProducer() {
  if (!producer || producerReady) return;
  try {
    await producer.connect();
    producerReady = true;
  } catch {
    /* */
  }
}

async function publishOrderCreated(payload) {
  await ensureProducer();
  if (!producerReady) return false;
  try {
    await producer.send({
      topic: 'order.created',
      messages: [{ value: JSON.stringify({ event: 'order.created', ...payload }) }],
    });
    return true;
  } catch {
    producerReady = false;
    return false;
  }
}

function setOrderStatus(id, status) {
  const r = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  return r.changes > 0;
}

async function startEventsConsumer() {
  if (!consumer) {
    logKafkaMode('order-service');
    return;
  }
  try {
    await ensureKafkaTopics(kafka);
    await consumer.connect();
    await consumer.subscribe({
      topics: ['stock.updated', 'payment.completed'],
      fromBeginning: false,
    });
    await consumer.run({
      eachMessage: async ({ topic, message }) => {
        try {
          const data = JSON.parse(message.value?.toString() || '{}');
          if (topic === 'stock.updated') {
            console.log('[order-service] stock.updated:', data.productId, data.stock);
          } else if (topic === 'payment.completed') {
            const orderId = data.orderId || data.order_id;
            if (orderId && setOrderStatus(orderId, 'paid')) {
              console.log('[order-service] order', orderId, '-> paid');
            }
          }
        } catch (e) {
          console.error('[order-service] kafka parse error', e);
        }
      },
    });
  } catch (e) {
    console.warn('[order-service] Kafka consumer indisponible:', e.message);
  }
}

function parseCart(userId) {
  const row = db.prepare('SELECT items_json FROM carts WHERE user_id = ?').get(userId);
  if (!row) return [];
  try {
    return JSON.parse(row.items_json);
  } catch {
    return [];
  }
}

function saveCart(userId, items) {
  db.prepare(
    `INSERT INTO carts (user_id, items_json, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET items_json=excluded.items_json, updated_at=datetime('now')`
  ).run(userId, JSON.stringify(items));
}

const app = express();
app.use(cors());
app.use(express.json());

app.get('/cart/:userId', (req, res) => {
  res.json({ userId: req.params.userId, items: parseCart(req.params.userId) });
});

app.post('/cart/:userId/items', (req, res) => {
  const { productId, quantity, unitPrice } = req.body || {};
  if (!productId || !quantity || unitPrice == null) {
    return res.status(400).json({ error: 'productId, quantity, unitPrice requis' });
  }
  const items = parseCart(req.params.userId);
  const idx = items.findIndex((i) => i.productId === productId);
  const entry = { productId, quantity: Number(quantity), unitPrice: Number(unitPrice) };
  if (idx >= 0) items[idx] = { ...items[idx], ...entry };
  else items.push(entry);
  saveCart(req.params.userId, items);
  res.json({ items });
});

app.put('/cart/:userId/items/:productId', (req, res) => {
  const qty = Number(req.body?.quantity);
  if (!Number.isFinite(qty) || qty < 1) return res.status(400).json({ error: 'quantity invalide' });
  const items = parseCart(req.params.userId).map((i) =>
    i.productId === req.params.productId ? { ...i, quantity: qty } : i
  );
  saveCart(req.params.userId, items);
  res.json({ items });
});

app.delete('/cart/:userId/items/:productId', (req, res) => {
  const items = parseCart(req.params.userId).filter((i) => i.productId !== req.params.productId);
  saveCart(req.params.userId, items);
  res.json({ items });
});

app.delete('/cart/:userId', (req, res) => {
  db.prepare('DELETE FROM carts WHERE user_id = ?').run(req.params.userId);
  res.json({ items: [] });
});

function computeTotal(items) {
  return items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
}

app.post('/orders', async (req, res) => {
  const { userId, userEmail, fromCart = true, items: bodyItems } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId requis' });
  let items = bodyItems;
  if (fromCart) {
    items = parseCart(userId);
    if (!items.length) return res.status(400).json({ error: 'Panier vide' });
  }
  if (!items?.length) return res.status(400).json({ error: 'items requis' });

  const stockResults = await Promise.all(
    items.map((i) => updateStockGrpc(i.productId, -Math.abs(Number(i.quantity))))
  );
  const stockFailure = stockResults.find((r) => !r.success);
  if (stockFailure) {
    await Promise.all(
      items.map((i, idx) =>
        stockResults[idx]?.success ? updateStockGrpc(i.productId, Math.abs(Number(i.quantity))) : Promise.resolve()
      )
    );
    return res.status(409).json({
      error: 'Stock insuffisant ou produit introuvable',
      detail: stockFailure.message,
    });
  }

  const total = computeTotal(items);
  const id = uuidv4();
  const status = 'pending_payment';
  db.prepare(
    `INSERT INTO orders (id, user_id, items_json, total, status, created_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))`
  ).run(id, userId, JSON.stringify(items), total, status);
  saveCart(userId, []);
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  const email = await resolveUserEmail(userId, userEmail);
  const orderPayload = { orderId: id, userId, userEmail: email, total, items };
  const kafkaOk = await publishOrderCreated(orderPayload).catch(() => false);
  if (!kafkaOk) await sendNotification('order.created', orderPayload, email);
  if (!kafkaOk) {
    triggerPaymentRest({ orderId: id, amount: total, userEmail: email, userId }).catch(() => {});
  }
  res.status(201).json({
    id: row.id,
    userId: row.user_id,
    items: JSON.parse(row.items_json),
    total: row.total,
    status: row.status,
    createdAt: row.created_at,
  });
});

app.get('/orders', (req, res) => {
  const { userId } = req.query;
  let rows;
  if (userId) {
    rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  } else {
    rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 200').all();
  }
  res.json(
    rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      items: JSON.parse(r.items_json),
      total: r.total,
      status: r.status,
      createdAt: r.created_at,
    }))
  );
});

app.get('/orders/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Commande introuvable' });
  res.json({
    id: row.id,
    userId: row.user_id,
    items: JSON.parse(row.items_json),
    total: row.total,
    status: row.status,
    createdAt: row.created_at,
  });
});

app.put('/orders/:id', (req, res) => {
  const { status } = req.body || {};
  if (!status) return res.status(400).json({ error: 'status requis' });
  const r = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Commande introuvable' });
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  res.json({
    id: row.id,
    userId: row.user_id,
    items: JSON.parse(row.items_json),
    total: row.total,
    status: row.status,
    createdAt: row.created_at,
  });
});

app.delete('/orders/:id', (req, res) => {
  const r = db.prepare('DELETE FROM orders WHERE id = ?').run(req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Commande introuvable' });
  res.json({ ok: true });
});

app.get('/health', (_, res) => res.json({ service: 'order-service', ok: true }));

function orderGrpcRow(row) {
  if (!row) {
    return { success: false, message: 'not found', id: '', user_id: '', items_json: '[]', total: 0, status: '', created_at: '' };
  }
  return {
    success: true,
    message: 'ok',
    id: row.id,
    user_id: row.user_id,
    items_json: row.items_json,
    total: row.total,
    status: row.status,
    created_at: row.created_at,
  };
}

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const orderProto = grpc.loadPackageDefinition(packageDefinition).order;

const grpcServer = new grpc.Server();
grpcServer.addService(orderProto.OrderService.service, {
  CreateOrder: async (call, cb) => {
    const { user_id, items = [], user_email: userEmail = '' } = call.request;
    const arr = items.map((i) => ({
      productId: i.product_id,
      quantity: i.quantity,
      unitPrice: i.unit_price,
    }));
    const stockResults = await Promise.all(
      arr.map((i) => updateStockGrpc(i.productId, -Math.abs(Number(i.quantity))))
    );
    const failure = stockResults.find((r) => !r.success);
    if (failure) {
      await Promise.all(
        arr.map((i, idx) =>
          stockResults[idx]?.success ? updateStockGrpc(i.productId, Math.abs(Number(i.quantity))) : Promise.resolve()
        )
      );
      return cb(null, { success: false, message: failure.message || 'stock insuffisant', id: '', user_id: '', items_json: '[]', total: 0, status: '', created_at: '' });
    }
    const total = arr.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const id = uuidv4();
    const status = 'pending_payment';
    db.prepare(
      `INSERT INTO orders (id, user_id, items_json, total, status, created_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))`
    ).run(id, user_id, JSON.stringify(arr), total, status);
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    const email = await resolveUserEmail(user_id, userEmail);
    const orderPayload = { orderId: id, userId: user_id, userEmail: email, total, items: arr };
    const kafkaOk = await publishOrderCreated(orderPayload).catch(() => false);
    if (!kafkaOk) await sendNotification('order.created', orderPayload, email);
    if (!kafkaOk) {
      triggerPaymentRest({ orderId: id, amount: total, userEmail: email, userId: user_id }).catch(() => {});
    }
    cb(null, orderGrpcRow(row));
  },
  GetOrder: (call, cb) => {
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(call.request.id);
    cb(null, orderGrpcRow(row));
  },
  UpdateOrder: (call, cb) => {
    const r = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(call.request.status, call.request.id);
    if (!r.changes) return cb(null, orderGrpcRow(null));
    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(call.request.id);
    cb(null, orderGrpcRow(row));
  },
  ListOrders: (call, cb) => {
    const rows = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
      .all(call.request.user_id);
    cb(null, { orders: rows.map((row) => orderGrpcRow(row)) });
  },
});

function cartGrpcResponse(userId, items, ok = true, message = 'ok') {
  return { success: ok, message, user_id: userId, items_json: JSON.stringify(items) };
}

grpcServer.addService(orderProto.CartService.service, {
  GetCart: (call, cb) => {
    cb(null, cartGrpcResponse(call.request.user_id, parseCart(call.request.user_id)));
  },
  AddItem: (call, cb) => {
    const { user_id, product_id, quantity, unit_price } = call.request;
    if (!user_id || !product_id || !quantity || unit_price == null) {
      return cb(null, cartGrpcResponse(user_id || '', [], false, 'champs manquants'));
    }
    const items = parseCart(user_id);
    const idx = items.findIndex((i) => i.productId === product_id);
    const entry = { productId: product_id, quantity: Number(quantity), unitPrice: Number(unit_price) };
    if (idx >= 0) items[idx] = { ...items[idx], ...entry };
    else items.push(entry);
    saveCart(user_id, items);
    cb(null, cartGrpcResponse(user_id, items));
  },
  UpdateItem: (call, cb) => {
    const { user_id, product_id, quantity } = call.request;
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty < 1) {
      return cb(null, cartGrpcResponse(user_id, parseCart(user_id), false, 'quantity invalide'));
    }
    const items = parseCart(user_id).map((i) =>
      i.productId === product_id ? { ...i, quantity: qty } : i
    );
    saveCart(user_id, items);
    cb(null, cartGrpcResponse(user_id, items));
  },
  RemoveItem: (call, cb) => {
    const { user_id, product_id } = call.request;
    const items = parseCart(user_id).filter((i) => i.productId !== product_id);
    saveCart(user_id, items);
    cb(null, cartGrpcResponse(user_id, items));
  },
  ClearCart: (call, cb) => {
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(call.request.user_id);
    cb(null, cartGrpcResponse(call.request.user_id, []));
  },
});

grpcServer.bindAsync(
  `0.0.0.0:${GRPC_PORT}`,
  grpc.ServerCredentials.createInsecure(),
  (err, port) => {
    if (err) throw err;
    console.log(`Order gRPC port ${port}`);
  }
);

app.listen(REST_PORT, async () => {
  console.log(`Order REST http://localhost:${REST_PORT}`);
  startEventsConsumer();
});
