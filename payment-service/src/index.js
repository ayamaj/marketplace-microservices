import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { Kafka } from 'kafkajs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_PATH = path.join(__dirname, '../../proto/payment.proto');
const REST_PORT = Number(process.env.PORT || 3004);
const GRPC_PORT = process.env.GRPC_PORT || '50054';
const KAFKA_BROKERS = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',');
const NOTIFICATION_URL = process.env.NOTIFICATION_URL || 'http://localhost:3005';
const ORDER_URL = process.env.ORDER_URL || 'http://localhost:3003';

async function notifyDirect(type, payload, recipient) {
  try {
    await fetch(`${NOTIFICATION_URL}/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, payload, recipient: recipient || 'system@localhost' }),
    });
  } catch {
    /* */
  }
}

async function markOrderPaidRest(orderId) {
  try {
    await fetch(`${ORDER_URL}/orders/${orderId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'paid' }),
    });
  } catch {
    /* */
  }
}

const kafka = new Kafka({
  clientId: 'payment-service',
  brokers: KAFKA_BROKERS,
  connectionTimeout: 4000,
  requestTimeout: 15000,
  retry: { initialRetryTime: 200, retries: 3 },
});
const producer = kafka.producer();
const consumer = kafka.consumer({ groupId: 'payment-service-orders' });
let producerReady = false;

async function ensureProducer() {
  if (producerReady) return;
  try {
    await producer.connect();
    producerReady = true;
  } catch {
    producerReady = false;
  }
}

async function publishPaymentCompleted(payload) {
  await ensureProducer();
  if (!producerReady) return false;
  try {
    await producer.send({
      topic: 'payment.completed',
      messages: [{ value: JSON.stringify({ event: 'payment.completed', ...payload }) }],
    });
    await producer.send({
      topic: 'notification.sent',
      messages: [
        {
          value: JSON.stringify({
            event: 'notification.sent',
            type: 'payment.success',
            ...payload,
          }),
        },
      ],
    });
    return true;
  } catch (e) {
    console.warn('[payment] kafka publish', e.message);
    producerReady = false;
    return false;
  }
}

const paymentSchema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 64 },
    order_id: { type: 'string', maxLength: 64 },
    amount: { type: 'number', minimum: 0 },
    status: { type: 'string', maxLength: 32 },
    payment_method: { type: 'string', maxLength: 64 },
    created_at: { type: 'string', maxLength: 40 },
  },
  required: ['id', 'order_id', 'amount', 'status', 'payment_method', 'created_at'],
};

let rxdb;
async function initRx() {
  rxdb = await createRxDatabase({
    name: 'payment_rxdb',
    storage: getRxStorageMemory(),
    ignoreDuplicate: true,
  });
  await rxdb.addCollections({
    payments: { schema: paymentSchema },
  });
}

function toPaymentDoc(row) {
  return {
    success: true,
    message: 'ok',
    id: row.id,
    order_id: row.order_id,
    amount: row.amount,
    status: row.status,
    payment_method: row.payment_method,
  };
}

async function insertPayment({ orderId, amount, paymentMethod, status }) {
  const id = uuidv4();
  const created_at = new Date().toISOString();
  await rxdb.payments.insert({
    id,
    order_id: orderId,
    amount,
    status,
    payment_method: paymentMethod,
    created_at,
  });
  return { id, order_id: orderId, amount, status, payment_method: paymentMethod };
}

async function processPaymentCore({ orderId, amount, paymentMethod, userEmail }) {
  const status = 'completed';
  const row = await insertPayment({ orderId, amount, paymentMethod, status });
  const kafkaOk = await publishPaymentCompleted({
    paymentId: row.id,
    orderId,
    amount,
    status,
    paymentMethod,
    userEmail,
  });
  if (!kafkaOk) {
    await notifyDirect(
      'payment.success',
      { paymentId: row.id, orderId, amount, status, paymentMethod },
      userEmail
    );
    markOrderPaidRest(orderId).catch(() => {});
  }
  return row;
}

const app = express();
app.use(cors());
app.use(express.json());

app.post('/payments', async (req, res) => {
  try {
    const { orderId, amount, paymentMethod = 'card', userEmail } = req.body || {};
    if (!orderId || amount == null) return res.status(400).json({ error: 'orderId et amount requis' });
    const row = await processPaymentCore({ orderId, amount: Number(amount), paymentMethod, userEmail });
    res.status(201).json({
      id: row.id,
      orderId: row.order_id,
      amount: row.amount,
      status: row.status,
      paymentMethod: row.payment_method,
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get('/payments/:id', async (req, res) => {
  const doc = await rxdb.payments.findOne({ selector: { id: req.params.id } }).exec();
  if (!doc) return res.status(404).json({ error: 'Paiement introuvable' });
  const j = doc.toJSON();
  res.json({
    id: j.id,
    orderId: j.order_id,
    amount: j.amount,
    status: j.status,
    paymentMethod: j.payment_method,
    createdAt: j.created_at,
  });
});

app.get('/payments/history', async (_req, res) => {
  const docs = await rxdb.payments
    .find({ sort: [{ created_at: 'desc' }], limit: 100 })
    .exec();
  res.json(
    docs.map((d) => {
      const j = d.toJSON();
      return {
        id: j.id,
        orderId: j.order_id,
        amount: j.amount,
        status: j.status,
        paymentMethod: j.payment_method,
        createdAt: j.created_at,
      };
    })
  );
});

app.get('/payments/:id/invoice', async (req, res) => {
  const doc = await rxdb.payments.findOne({ selector: { id: req.params.id } }).exec();
  if (!doc) return res.status(404).type('text/plain').send('Paiement introuvable');
  const j = doc.toJSON();
  const orderUrl = process.env.ORDER_URL || 'http://localhost:3003';
  let order = null;
  try {
    const r = await fetch(`${orderUrl}/orders/${j.order_id}`);
    if (r.ok) order = await r.json();
  } catch {
    /* */
  }
  const lines = [];
  lines.push('=========================================');
  lines.push('   MARKETPLACE MICROSERVICES — FACTURE   ');
  lines.push('=========================================');
  lines.push(`Facture       : ${j.id}`);
  lines.push(`Commande      : ${j.order_id}`);
  lines.push(`Date          : ${j.created_at}`);
  lines.push(`Méthode       : ${j.payment_method}`);
  lines.push(`Statut        : ${j.status}`);
  lines.push('-----------------------------------------');
  if (order) {
    lines.push(`Client        : ${order.userId}`);
    lines.push('Articles :');
    for (const it of order.items || []) {
      lines.push(
        `  - ${it.productId.slice(0, 8)}…  x ${it.quantity}  @ ${Number(it.unitPrice).toFixed(2)} TND`
      );
    }
    lines.push('-----------------------------------------');
  }
  lines.push(`TOTAL         : ${Number(j.amount).toFixed(2)} TND`);
  lines.push('=========================================');
  lines.push('Merci pour votre achat.');
  res
    .type('text/plain; charset=utf-8')
    .set('Content-Disposition', `inline; filename="invoice-${j.id}.txt"`)
    .send(lines.join('\n'));
});

app.get('/health', (_, res) => res.json({ service: 'payment-service', ok: true }));

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const paymentProto = grpc.loadPackageDefinition(packageDefinition).payment;

const grpcServer = new grpc.Server();
grpcServer.addService(paymentProto.PaymentService.service, {
  ProcessPayment: async (call, cb) => {
    try {
      const row = await processPaymentCore({
        orderId: call.request.order_id,
        amount: call.request.amount,
        paymentMethod: call.request.payment_method || 'card',
      });
      cb(null, toPaymentDoc(row));
    } catch (e) {
      cb(null, { success: false, message: String(e.message || e), id: '', order_id: '', amount: 0, status: '', payment_method: '' });
    }
  },
  VerifyPayment: async (call, cb) => {
    const doc = await rxdb.payments.findOne({ selector: { id: call.request.id } }).exec();
    if (!doc) return cb(null, { success: false, message: 'not found', status: '' });
    const j = doc.toJSON();
    cb(null, { success: true, message: 'ok', status: j.status });
  },
  GetPayment: async (call, cb) => {
    const doc = await rxdb.payments.findOne({ selector: { id: call.request.id } }).exec();
    if (!doc) {
      return cb(null, { success: false, message: 'not found', id: '', order_id: '', amount: 0, status: '', payment_method: '' });
    }
    cb(null, toPaymentDoc(doc.toJSON()));
  },
  ListHistory: async (_call, cb) => {
    const docs = await rxdb.payments
      .find({ sort: [{ created_at: 'desc' }], limit: 100 })
      .exec();
    cb(null, { payments: docs.map((d) => toPaymentDoc(d.toJSON())) });
  },
});

async function startKafkaConsumer() {
  try {
    await consumer.connect();
    await consumer.subscribe({ topic: 'order.created', fromBeginning: false });
    await consumer.run({
      eachMessage: async ({ message }) => {
        try {
          const data = JSON.parse(message.value?.toString() || '{}');
          if (data.event !== 'order.created' && !data.orderId) return;
          const orderId = data.orderId || data.order_id;
          const total = data.total ?? data.amount;
          if (!orderId || total == null) return;
          await processPaymentCore({
            orderId,
            amount: Number(total),
            paymentMethod: 'kafka-auto',
            userEmail: data.userEmail,
          });
        } catch (e) {
          console.error('[payment] consumer error', e);
        }
      },
    });
  } catch (e) {
    console.warn('[payment] Kafka indisponible:', e.message);
  }
}

async function main() {
  await initRx();
  grpcServer.bindAsync(
    `0.0.0.0:${GRPC_PORT}`,
    grpc.ServerCredentials.createInsecure(),
    (err, port) => {
      if (err) throw err;
      console.log(`Payment gRPC port ${port}`);
    }
  );
  app.listen(REST_PORT, () => {
    console.log(`Payment REST http://localhost:${REST_PORT}`);
    ensureProducer().catch(() => {});
    startKafkaConsumer();
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
