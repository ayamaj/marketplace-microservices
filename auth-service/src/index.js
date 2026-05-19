import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { KAFKA_ENABLED, KAFKA_BROKERS } from '../../shared/kafka.mjs';
import { sendNotification, normalizeEmail } from '../../shared/notify.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_PATH = path.join(__dirname, '../../proto/auth.proto');
const DB_PATH = process.env.AUTH_DB_PATH || path.join(__dirname, '../data/auth.db');
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';
const REST_PORT = Number(process.env.PORT || 3001);
const GRPC_PORT = process.env.GRPC_PORT || '50051';
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('client','seller','admin')),
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function authMiddleware(req, res, next) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'Token manquant' });
  try {
    const payload = jwt.verify(h.slice(7), JWT_SECRET);
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: 'Token invalide' });
  }
}

const app = express();
app.use(cors());
app.use(express.json());

app.post('/auth/register', (req, res) => {
  const { username, email, password, role = 'client' } = req.body || {};
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'username, email, password requis' });
  }
  if (!['client', 'seller', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'role invalide' });
  }
  const id = uuidv4();
  const hash = bcrypt.hashSync(password, 10);
  try {
    db.prepare(
      `INSERT INTO users (id, username, email, password_hash, role, email_verified, created_at)
       VALUES (?, ?, ?, ?, ?, 1, datetime('now'))`
    ).run(id, username, email, hash, role);
    publishAccountCreated({ userId: id, email, role }).catch(() => {});
    return res.status(201).json({
      id,
      username,
      email,
      role,
      message: 'Compte créé (email considéré comme validé en mode démo)',
    });
  } catch (e) {
    if (String(e).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email ou nom d\'utilisateur déjà utilisé' });
    }
    return res.status(500).json({ error: 'Erreur serveur' });
  }
});

app.post('/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email et password requis' });
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Identifiants invalides' });
  }
  const token = signToken({ id: row.id, role: row.role, email: row.email });
  res.json({ token, role: row.role, userId: row.id, email: row.email, username: row.username });
});

app.get('/auth/users', authMiddleware, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin uniquement' });
  const rows = db.prepare('SELECT id, username, email, role, email_verified FROM users ORDER BY created_at DESC').all();
  res.json(rows);
});

/** Email par id — utilisé par product/notification (réseau interne). */
app.get('/internal/users/:id/email', (req, res) => {
  const row = db.prepare('SELECT email FROM users WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json({ email: row.email });
});

app.get('/auth/profile', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT id, username, email, role, email_verified FROM users WHERE id = ?').get(req.user.sub);
  if (!row) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json(row);
});

app.put('/auth/profile', authMiddleware, (req, res) => {
  const { username, email, password } = req.body || {};
  const id = req.user.sub;
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Utilisateur introuvable' });
  let sql = 'UPDATE users SET ';
  const parts = [];
  const vals = [];
  if (username) {
    parts.push('username = ?');
    vals.push(username);
  }
  if (email) {
    parts.push('email = ?');
    vals.push(email);
  }
  if (password) {
    parts.push('password_hash = ?');
    vals.push(bcrypt.hashSync(password, 10));
  }
  if (!parts.length) return res.status(400).json({ error: 'Aucun champ à mettre à jour' });
  sql += parts.join(', ') + ' WHERE id = ?';
  vals.push(id);
  try {
    db.prepare(sql).run(...vals);
  } catch (e) {
    if (String(e).includes('UNIQUE')) return res.status(409).json({ error: 'Email ou username déjà pris' });
    throw e;
  }
  const updated = db.prepare('SELECT id, username, email, role, email_verified FROM users WHERE id = ?').get(id);
  res.json(updated);
});

app.delete('/auth/user/:id', authMiddleware, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin uniquement' });
  const r = db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Utilisateur introuvable' });
  res.json({ ok: true });
});

app.get('/health', (_, res) => res.json({ service: 'auth-service', ok: true }));

let kafkaProducer = null;
let kafkaProducerReady = false;
async function publishAccountCreated(payload) {
  const email = normalizeEmail(payload.email);
  const accountPayload = { userId: payload.userId, email, role: payload.role };
  await sendNotification('account.created', accountPayload, email);

  let kafkaOk = false;
  if (!KAFKA_ENABLED) {
    return;
  }
  try {
    const { Kafka, logLevel } = await import('kafkajs');
    if (!kafkaProducer) {
      const kafka = new Kafka({
        clientId: 'auth-service',
        brokers: KAFKA_BROKERS,
        connectionTimeout: 3000,
        requestTimeout: 8000,
        retry: { initialRetryTime: 100, retries: 1 },
        logLevel: logLevel.NOTHING,
      });
      kafkaProducer = kafka.producer();
      await kafkaProducer.connect();
      kafkaProducerReady = true;
    }
    if (kafkaProducerReady) {
      await kafkaProducer.send({
        topic: 'account.created',
        messages: [
          {
            value: JSON.stringify({
              event: 'account.created',
              userId: payload.userId,
              email: payload.email,
              role: payload.role,
            }),
          },
        ],
      });
      kafkaOk = true;
    }
  } catch {
    kafkaProducerReady = false;
  }
}

function validateTokenImpl(token) {
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return {
      valid: true,
      user_id: payload.sub,
      role: payload.role,
      email: payload.email,
      message: 'ok',
    };
  } catch {
    return { valid: false, user_id: '', role: '', email: '', message: 'invalid' };
  }
}

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const authProto = grpc.loadPackageDefinition(packageDefinition).auth;

const grpcServer = new grpc.Server();
grpcServer.addService(authProto.AuthService.service, {
  Register: (call, cb) => {
    const { username, email, password, role = 'client' } = call.request;
    if (!username || !email || !password) {
      return cb(null, { success: false, message: 'champs manquants', user_id: '' });
    }
    let r = String(role || 'client');
    if (!['client', 'seller', 'admin'].includes(r)) r = 'client';
    const id = uuidv4();
    const hash = bcrypt.hashSync(password, 10);
    try {
      db.prepare(
        `INSERT INTO users (id, username, email, password_hash, role, email_verified, created_at)
         VALUES (?, ?, ?, ?, ?, 1, datetime('now'))`
      ).run(id, username, email, hash, r);
      publishAccountCreated({ userId: id, email, role }).catch(() => {});
      cb(null, { success: true, message: 'ok', user_id: id });
    } catch (e) {
      const msg = String(e.message || e);
      if (msg.includes('UNIQUE')) {
        return cb(null, { success: false, message: 'Email ou nom d\'utilisateur déjà utilisé', user_id: '' });
      }
      cb(null, { success: false, message: msg, user_id: '' });
    }
  },
  Login: (call, cb) => {
    const { email, password } = call.request;
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
      return cb(null, { success: false, token: '', role: '', user_id: '', message: 'invalid' });
    }
    const token = signToken({ id: row.id, role: row.role, email: row.email });
    cb(null, {
      success: true,
      token,
      role: row.role,
      user_id: row.id,
      message: 'ok',
    });
  },
  ValidateToken: (call, cb) => {
    const r = validateTokenImpl(call.request.token);
    cb(null, r);
  },
});

grpcServer.bindAsync(
  `0.0.0.0:${GRPC_PORT}`,
  grpc.ServerCredentials.createInsecure(),
  (err, port) => {
    if (err) throw err;
    console.log(`Auth gRPC sur le port ${port}`);
  }
);

app.listen(REST_PORT, () => console.log(`Auth REST http://localhost:${REST_PORT}`));
