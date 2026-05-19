import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import Database from 'better-sqlite3';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { createKafka, logKafkaMode } from '../../shared/kafka.mjs';
import { sendNotification, normalizeEmail } from '../../shared/notify.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_PATH = path.join(__dirname, '../../proto/product.proto');
const DB_PATH = process.env.PRODUCT_DB_PATH || path.join(__dirname, '../data/products.db');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '../uploads');
const REST_PORT = Number(process.env.PORT || 3002);
const GRPC_PORT = process.env.GRPC_PORT || '50052';
const AUTH_URL = process.env.AUTH_URL || 'http://localhost:3001';
async function sellerEmailFor(sellerId) {
  if (!sellerId) return '';
  try {
    const r = await fetch(`${AUTH_URL}/internal/users/${sellerId}/email`);
    if (!r.ok) return '';
    const j = await r.json();
    return j.email || '';
  } catch {
    return '';
  }
}

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
  );
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    category TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    image TEXT,
    created_at TEXT NOT NULL
  );
`);

const catCount = db.prepare('SELECT COUNT(*) as c FROM categories').get().c;
if (!catCount) {
  for (const name of ['Électronique', 'Maison', 'Sport', 'Livres']) {
    db.prepare('INSERT OR IGNORE INTO categories (id, name) VALUES (?, ?)').run(uuidv4(), name);
  }
}

const kafka = createKafka('product-service');
const producer = kafka?.producer();
let producerReady = false;
async function ensureProducer() {
  if (!producer || producerReady) return;
  try {
    await producer.connect();
    producerReady = true;
  } catch {
    /* Kafka non disponible */
  }
}

async function publish(topic, payload) {
  await ensureProducer();
  if (!producerReady) return false;
  try {
    await producer.send({ topic, messages: [{ value: JSON.stringify(payload) }] });
    return true;
  } catch {
    return false;
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${uuidv4()}${path.extname(file.originalname) || '.jpg'}`),
});
const upload = multer({ storage });

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOAD_DIR));

function rowToProduct(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    price: row.price,
    stock: row.stock,
    category: row.category,
    sellerId: row.seller_id,
    image: row.image,
    createdAt: row.created_at,
  };
}

app.get('/categories', (_req, res) => {
  const rows = db.prepare('SELECT id, name FROM categories ORDER BY name').all();
  res.json(rows);
});

app.post('/categories', (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ error: 'name requis' });
  const id = uuidv4();
  try {
    db.prepare('INSERT INTO categories (id, name) VALUES (?, ?)').run(id, name);
    res.status(201).json({ id, name });
  } catch {
    res.status(409).json({ error: 'Catégorie existante' });
  }
});

app.put('/categories/:id', (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ error: 'name requis' });
  const r = db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Introuvable' });
  res.json({ id: req.params.id, name });
});

app.delete('/categories/:id', (req, res) => {
  const r = db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Introuvable' });
  res.json({ ok: true });
});

app.get('/products', (req, res) => {
  const { category, sellerId } = req.query;
  let sql = 'SELECT * FROM products WHERE 1=1';
  const params = [];
  if (category) {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (sellerId) {
    sql += ' AND seller_id = ?';
    params.push(sellerId);
  }
  sql += ' ORDER BY created_at DESC';
  const rows = db.prepare(sql).all(...params);
  res.json(rows.map(rowToProduct));
});

app.get('/products/search', (req, res) => {
  const q = (req.query.q || '').toString().trim();
  if (!q) return res.json([]);
  const rows = db
    .prepare(
      `SELECT * FROM products WHERE title LIKE ? OR description LIKE ? ORDER BY created_at DESC LIMIT 50`
    )
    .all(`%${q}%`, `%${q}%`);
  res.json(rows.map(rowToProduct));
});

app.get('/products/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Produit introuvable' });
  res.json(rowToProduct(row));
});

app.post('/products', (req, res, next) => {
  const ct = req.headers['content-type'] || '';
  if (ct.includes('multipart/form-data')) return upload.single('image')(req, res, next);
  next();
}, (req, res) => {
  const { title, description, price, stock, category, sellerId } = { ...req.body, ...req.query };
  if (!title || price == null || !category || !sellerId) {
    return res.status(400).json({ error: 'title, price, category, sellerId requis' });
  }
  const id = uuidv4();
  const image = req.file ? `/uploads/${req.file.filename}` : req.body.image || null;
  db.prepare(
    `INSERT INTO products (id, title, description, price, stock, category, seller_id, image, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    id,
    title,
    description || '',
    Number(price),
    Number(stock ?? 0),
    category,
    sellerId,
    image
  );
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  publish('product.updated', { event: 'product.updated', productId: id, action: 'created' }).catch(() => {});
  res.status(201).json(rowToProduct(row));
});

app.put('/products/:id', (req, res, next) => {
  const ct = req.headers['content-type'] || '';
  if (ct.includes('multipart/form-data')) return upload.single('image')(req, res, next);
  next();
}, (req, res) => {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Produit introuvable' });
  const body = req.body || {};
  const image = req.file ? `/uploads/${req.file.filename}` : body.image ?? row.image;
  db.prepare(
    `UPDATE products SET title=?, description=?, price=?, stock=?, category=?, image=?
     WHERE id=?`
  ).run(
    body.title ?? row.title,
    body.description ?? row.description,
    Number(body.price ?? row.price),
    Number(body.stock ?? row.stock),
    body.category ?? row.category,
    image,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  publish('product.updated', { event: 'product.updated', productId: req.params.id }).catch(() => {});
  res.json(rowToProduct(updated));
});

app.delete('/products/:id', (req, res) => {
  const r = db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Produit introuvable' });
  publish('product.updated', { event: 'product.updated', productId: req.params.id, action: 'deleted' }).catch(() => {});
  res.json({ ok: true });
});

app.patch('/products/:id/stock', (req, res) => {
  const { delta } = req.body || {};
  if (delta == null) return res.status(400).json({ error: 'delta requis' });
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Produit introuvable' });
  const next = row.stock + Number(delta);
  if (next < 0) return res.status(400).json({ error: 'Stock insuffisant' });
  db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(next, req.params.id);
  publish('stock.updated', {
    event: 'stock.updated',
    productId: req.params.id,
    stock: next,
    sellerId: row.seller_id,
  }).catch(() => {});
  if (next > 0 && next <= 5) {
    sellerEmailFor(row.seller_id).then(async (sellerEmail) => {
      const lowPayload = {
        event: 'stock.low',
        productId: req.params.id,
        stock: next,
        title: row.title,
        sellerId: row.seller_id,
        sellerEmail,
      };
      await sendNotification('stock.low', lowPayload, normalizeEmail(sellerEmail));
      await publish('stock.low', lowPayload);
    });
  }
  res.json({ id: req.params.id, stock: next });
});

app.get('/health', (_, res) => res.json({ service: 'product-service', ok: true }));

function productResponseFromRow(row, success = true, message = 'ok') {
  if (!row) return { success: false, message: 'not found', id: '', title: '', description: '', price: 0, stock: 0, category: '', seller_id: '', image: '' };
  return {
    success,
    message,
    id: row.id,
    title: row.title,
    description: row.description,
    price: row.price,
    stock: row.stock,
    category: row.category,
    seller_id: row.seller_id,
    image: row.image || '',
  };
}

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const productProto = grpc.loadPackageDefinition(packageDefinition).product;

const grpcServer = new grpc.Server();
grpcServer.addService(productProto.ProductService.service, {
  CreateProduct: (call, cb) => {
    const raw = call.request || {};
    const p = {
      title: String(raw.title ?? '').trim(),
      description: String(raw.description ?? ''),
      price: Number(raw.price ?? 0),
      stock: Number(raw.stock ?? 0),
      category: String(raw.category ?? '').trim(),
      seller_id: String(raw.seller_id ?? raw.sellerId ?? '').trim(),
      image: String(raw.image ?? ''),
    };
    if (!p.title || !Number.isFinite(p.price) || !p.category || !p.seller_id) {
      return cb(null, {
        success: false,
        message: 'title, price, category et seller_id requis',
        id: '',
        title: '',
        description: '',
        price: 0,
        stock: 0,
        category: '',
        seller_id: '',
        image: '',
      });
    }
    const id = uuidv4();
    try {
      db.prepare(
        `INSERT INTO products (id, title, description, price, stock, category, seller_id, image, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      ).run(
        id,
        p.title,
        p.description,
        p.price,
        p.stock,
        p.category,
        p.seller_id,
        p.image
      );
      const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      publish('product.updated', { event: 'product.updated', productId: id }).catch(() => {});
      cb(null, productResponseFromRow(row));
    } catch (e) {
      cb(null, { success: false, message: String(e.message || e), id: '', title: '', description: '', price: 0, stock: 0, category: '', seller_id: '', image: '' });
    }
  },
  GetProduct: (call, cb) => {
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(call.request.id);
    cb(null, productResponseFromRow(row, !!row, row ? 'ok' : 'not found'));
  },
  UpdateProduct: (call, cb) => {
    const u = call.request;
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(u.id);
    if (!row) return cb(null, productResponseFromRow(null, false, 'not found'));
    db.prepare(
      `UPDATE products SET title=?, description=?, price=?, stock=?, category=?, image=? WHERE id=?`
    ).run(
      u.title || row.title,
      u.description ?? row.description,
      u.price || row.price,
      u.stock ?? row.stock,
      u.category || row.category,
      u.image ?? row.image,
      u.id
    );
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(u.id);
    publish('product.updated', { event: 'product.updated', productId: u.id }).catch(() => {});
    cb(null, productResponseFromRow(updated));
  },
  DeleteProduct: (call, cb) => {
    const r = db.prepare('DELETE FROM products WHERE id = ?').run(call.request.id);
    if (r.changes) publish('product.updated', { event: 'product.updated', productId: call.request.id, action: 'deleted' }).catch(() => {});
    cb(null, { success: !!r.changes, message: r.changes ? 'ok' : 'not found' });
  },
  UpdateStock: async (call, cb) => {
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(call.request.id);
    if (!row) return cb(null, { success: false, message: 'not found', stock: 0 });
    const next = row.stock + (call.request.quantity_delta || 0);
    if (next < 0) return cb(null, { success: false, message: 'insufficient', stock: row.stock });
    db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(next, call.request.id);
    publish('stock.updated', {
      event: 'stock.updated',
      productId: call.request.id,
      stock: next,
      sellerId: row.seller_id,
    }).catch(() => {});
    if (next > 0 && next <= 5) {
      try {
        const sellerEmail = await sellerEmailFor(row.seller_id);
        const lowPayload = {
          event: 'stock.low',
          productId: call.request.id,
          stock: next,
          title: row.title,
          sellerId: row.seller_id,
          sellerEmail,
        };
        await sendNotification('stock.low', lowPayload, normalizeEmail(sellerEmail));
        await publish('stock.low', lowPayload).catch(() => {});
      } catch (e) {
        console.warn('[product] stock.low notify', e.message);
      }
    }
    cb(null, { success: true, message: 'ok', stock: next });
  },
  ListProducts: (call, cb) => {
    const { search = '', category = '', seller_id: sellerId = '' } = call.request;
    let rows;
    if (sellerId) {
      rows = db
        .prepare('SELECT * FROM products WHERE seller_id = ? ORDER BY created_at DESC LIMIT 100')
        .all(sellerId);
    } else if (search) {
      rows = db
        .prepare(`SELECT * FROM products WHERE title LIKE ? OR description LIKE ? ORDER BY created_at DESC LIMIT 100`)
        .all(`%${search}%`, `%${search}%`);
    } else if (category) {
      rows = db.prepare('SELECT * FROM products WHERE category = ? ORDER BY created_at DESC').all(category);
    } else {
      rows = db.prepare('SELECT * FROM products ORDER BY created_at DESC LIMIT 100').all();
    }
    cb(null, { products: rows.map((r) => productResponseFromRow(r)) });
  },
});

grpcServer.bindAsync(
  `0.0.0.0:${GRPC_PORT}`,
  grpc.ServerCredentials.createInsecure(),
  (err, port) => {
    if (err) throw err;
    console.log(`Product gRPC port ${port}`);
  }
);

app.listen(REST_PORT, () => {
  console.log(`Product REST http://localhost:${REST_PORT}`);
  logKafkaMode('product-service');
});
