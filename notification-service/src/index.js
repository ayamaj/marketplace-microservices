import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';
import express from 'express';
import cors from 'cors';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { Kafka } from 'kafkajs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_PATH = path.join(__dirname, '../../proto/notification.proto');
const REST_PORT = Number(process.env.PORT || 3005);
const GRPC_PORT = process.env.GRPC_PORT || '50055';
const KAFKA_BROKERS = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',');

const kafka = new Kafka({
  clientId: 'notification-service',
  brokers: KAFKA_BROKERS,
  connectionTimeout: 4000,
  requestTimeout: 15000,
  retry: { initialRetryTime: 200, retries: 3 },
});
const producer = kafka.producer();
const consumer = kafka.consumer({ groupId: 'notification-service-main' });
let producerReady = false;

async function ensureProducer() {
  if (producerReady) return;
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

async function logNotification({ type, payloadJson, recipientEmail }) {
  const id = randomUUID();
  const created_at = new Date().toISOString();
  await rxdb.notifications.insert({
    id,
    type,
    payload_json: payloadJson,
    recipient_email: recipientEmail,
    created_at,
  });
  console.log(`[NOTIF:${type}] -> ${recipientEmail}`, payloadJson);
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
    const limit = call.request.limit || 50;
    const docs = await rxdb.notifications
      .find({ sort: [{ created_at: 'desc' }], limit })
      .exec();
    cb(null, {
      entries: docs.map((d) => {
        const j = d.toJSON();
        return { id: j.id, type: j.type, payload_json: j.payload_json, recipient_email: j.recipient_email, created_at: j.created_at };
      }),
    });
  },
});

async function handleKafkaPayload(topic, raw) {
  const data = JSON.parse(raw);
  const email = data.email || data.userEmail || 'client@localhost';
  if (topic === 'order.created') {
    await logNotification({
      type: 'order.created',
      payloadJson: JSON.stringify(data),
      recipientEmail: email,
    });
  } else if (topic === 'payment.completed') {
    await logNotification({
      type: 'payment.success',
      payloadJson: JSON.stringify(data),
      recipientEmail: email,
    });
  } else if (topic === 'stock.low') {
    await logNotification({
      type: 'stock.low',
      payloadJson: JSON.stringify(data),
      recipientEmail: data.sellerEmail || 'seller@localhost',
    });
  } else if (topic === 'account.created') {
    await logNotification({
      type: 'account.created',
      payloadJson: JSON.stringify(data),
      recipientEmail: data.email || email,
    });
  }
}

async function startKafka() {
  try {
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
  } catch (e) {
    console.warn('[notification] Kafka indisponible:', e.message);
  }
}

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ service: 'notification-service', ok: true }));

app.get('/notifications', async (req, res) => {
  const limit = Number(req.query.limit) || 50;
  const recipient = req.query.recipient;
  let docs;
  if (recipient) {
    docs = await rxdb.notifications
      .find({ selector: { recipient_email: recipient }, sort: [{ created_at: 'desc' }], limit })
      .exec();
  } else {
    docs = await rxdb.notifications
      .find({ sort: [{ created_at: 'desc' }], limit })
      .exec();
  }
  res.json(
    docs.map((d) => {
      const j = d.toJSON();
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
