import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import express from 'express';
import cors from 'cors';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { createKafka, logKafkaMode, ensureKafkaTopics } from '../../shared/kafka.mjs';
import { resolveUserEmail } from '../../shared/user-email.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_PATH = path.join(__dirname, '../../proto/notification.proto');
const REST_PORT = Number(process.env.PORT || 3005);
const GRPC_PORT = process.env.GRPC_PORT || '50055';
const kafka = createKafka('notification-service');
const producer = kafka?.producer();
const consumer = kafka?.consumer({ groupId: 'notification-service-main' });
let producerReady = false;

async function ensureProducer() {
  if (!producer || producerReady) return;
  try {
    await producer.connect();
    producerReady = true;
  } catch {
    /* */
  }
}

async function publishNotificationSent(payload) {
  try {
    await ensureProducer();
    if (!producerReady) return;
    await producer.send({
      topic: 'notification.sent',
      messages: [{ value: JSON.stringify({ event: 'notification.sent', ...payload }) }],
    });
  } catch {
    /* */
  }
}

const notifSchema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 64 },
    type: { type: 'string', maxLength: 64 },
    payload_json: { type: 'string' },
    recipient_email: { type: 'string', maxLength: 200 },
    created_at: { type: 'string', maxLength: 40 },
  },
  required: ['id', 'type', 'payload_json', 'recipient_email', 'created_at'],
};

let rxdb;
async function initRx() {
  rxdb = await createRxDatabase({
    name: 'notification_rxdb',
    storage: getRxStorageMemory(),
    ignoreDuplicate: true,
  });
  await rxdb.addCollections({
    notifications: { schema: notifSchema },
  });
}

function normalizeEmail(email) {
  return String(email || 'system@localhost').trim().toLowerCase();
}

async function listNotificationEntries(recipientEmail, limit = 50) {
  const recipient = normalizeEmail(recipientEmail);
  let docs;
  if (recipient && recipient !== 'system@localhost') {
    docs = await rxdb.notifications
      .find({
        selector: { recipient_email: { $eq: recipient } },
        sort: [{ created_at: 'desc' }],
        limit,
      })
      .exec();
  } else {
    docs = await rxdb.notifications.find({ sort: [{ created_at: 'desc' }], limit }).exec();
  }
  return docs.map((d) => {
    const j = d.toJSON();
    return {
      id: j.id,
      type: j.type,
      payload_json: j.payload_json,
      recipient_email: j.recipient_email,
      created_at: j.created_at,
    };
  });
}

async function logNotification({ type, payloadJson, recipientEmail }) {
  const email = normalizeEmail(recipientEmail);
  const id = randomUUID();
  const created_at = new Date().toISOString();
  await rxdb.notifications.insert({
    id,
    type,
    payload_json: payloadJson,
    recipient_email: email,
    created_at,
  });
  console.log(`[NOTIF:${type}] -> ${email}`, payloadJson);
  await publishNotificationSent({ notificationId: id, type, recipientEmail });
  return { id, type, payloadJson, recipientEmail, created_at };
}

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});
const notificationProto = grpc.loadPackageDefinition(packageDefinition).notification;

const grpcServer = new grpc.Server();
grpcServer.addService(notificationProto.NotificationService.service, {
  SendNotification: async (call, cb) => {
    try {
      const r = await logNotification({
        type: call.request.type,
        payloadJson: call.request.payload_json || '{}',
        recipientEmail: call.request.recipient_email || 'system@localhost',
      });
      cb(null, { success: true, message: 'ok', id: r.id });
    } catch (e) {
      cb(null, { success: false, message: String(e.message || e), id: '' });
    }
  },
  ListNotifications: async (call, cb) => {
    try {
      const entries = await listNotificationEntries(
        call.request.recipient_email || '',
        call.request.limit || 50
      );
      cb(null, { entries });
    } catch (e) {
      cb(null, { entries: [] });
      console.error('[notification] ListNotifications', e);
    }
  },
});

async function recipientFromEvent(data) {
  const userId = data.userId || data.user_id || '';
  const hint =
    data.userEmail || data.user_email || data.email || data.sellerEmail || data.seller_email || '';
  const resolved = await resolveUserEmail(userId, hint);
  return resolved || normalizeEmail(hint) || 'system@localhost';
}

async function handleKafkaPayload(topic, raw) {
  const data = JSON.parse(raw);
  if (topic === 'order.created') {
    await logNotification({
      type: 'order.created',
      payloadJson: JSON.stringify(data),
      recipientEmail: await recipientFromEvent(data),
    });
  } else if (topic === 'payment.completed') {
    await logNotification({
      type: 'payment.success',
      payloadJson: JSON.stringify(data),
      recipientEmail: await recipientFromEvent(data),
    });
  } else if (topic === 'stock.low') {
    const sellerId = data.sellerId || data.seller_id || '';
    await logNotification({
      type: 'stock.low',
      payloadJson: JSON.stringify(data),
      recipientEmail: await resolveUserEmail(
        sellerId,
        data.sellerEmail || data.seller_email || ''
      ),
    });
  } else if (topic === 'account.created') {
    await logNotification({
      type: 'account.created',
      payloadJson: JSON.stringify(data),
      recipientEmail: await recipientFromEvent(data),
    });
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function startKafka() {
  if (!consumer) {
    logKafkaMode('notification-service');
    return;
  }
  for (let attempt = 1; attempt <= 15; attempt++) {
    try {
      await ensureKafkaTopics(kafka);
      await consumer.connect();
      await consumer.subscribe({
        topics: ['order.created', 'payment.completed', 'stock.low', 'account.created'],
        fromBeginning: false,
      });
      await consumer.run({
        eachMessage: async ({ topic, message }) => {
          try {
            await handleKafkaPayload(topic, message.value?.toString() || '{}');
          } catch (e) {
            console.error('[notification] kafka handler', e);
          }
        },
      });
      console.log('[notification-service] Consommateur Kafka actif');
      return;
    } catch (e) {
      console.warn(`[notification] Kafka tentative ${attempt}/15: ${e.message}`);
      await sleep(2000);
    }
  }
  console.warn('[notification] Kafka indisponible — notifications via POST /notifications uniquement');
}

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ service: 'notification-service', ok: true }));

app.get('/notifications', async (req, res) => {
  try {
    const limit = Number(req.query.limit) || 50;
    const entries = await listNotificationEntries(req.query.recipient || '', limit);
    res.json(
      entries.map((j) => {
        let payload = null;
        try {
          payload = JSON.parse(j.payload_json);
        } catch {
          /* */
        }
        return {
          id: j.id,
          type: j.type,
          recipient: j.recipient_email,
          payload,
          createdAt: j.created_at,
        };
      })
    );
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/notifications', async (req, res) => {
  const { type, payload, recipient } = req.body || {};
  if (!type) return res.status(400).json({ error: 'type requis' });
  const r = await logNotification({
    type,
    payloadJson: JSON.stringify(payload || {}),
    recipientEmail: recipient || 'system@localhost',
  });
  res.status(201).json({ id: r.id, type: r.type, recipient: r.recipientEmail, createdAt: r.created_at });
});

async function main() {
  await initRx();
  grpcServer.bindAsync(
    `0.0.0.0:${GRPC_PORT}`,
    grpc.ServerCredentials.createInsecure(),
    (err, port) => {
      if (err) throw err;
      console.log(`Notification gRPC port ${port}`);
    }
  );
  app.listen(REST_PORT, () => console.log(`Notification REST http://localhost:${REST_PORT}`));
  startKafka();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
