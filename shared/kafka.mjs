import { Kafka, logLevel } from 'kafkajs';

/**
 * Kafka est optionnel. En dev, mettre KAFKA_ENABLED=false (défaut dans npm run dev)
 * pour éviter les erreurs ECONNREFUSED si aucun broker n'est démarré.
 * Le flux REST de secours (paiement / notifications) reste actif.
 */
export const KAFKA_ENABLED = process.env.KAFKA_ENABLED !== 'false';

export const KAFKA_BROKERS = (process.env.KAFKA_BROKERS || 'localhost:9092')
  .split(',')
  .map((b) => b.trim())
  .filter(Boolean);

export function createKafka(clientId) {
  if (!KAFKA_ENABLED) return null;
  return new Kafka({
    clientId,
    brokers: KAFKA_BROKERS,
    connectionTimeout: 3000,
    requestTimeout: 8000,
    retry: { initialRetryTime: 100, retries: 1 },
    logLevel: logLevel.NOTHING,
  });
}

export function logKafkaMode(serviceName) {
  if (!KAFKA_ENABLED) {
    console.log(`[${serviceName}] Kafka désactivé (KAFKA_ENABLED=false) — mode REST de secours`);
  }
}

export const MARKETPLACE_TOPICS = [
  'order.created',
  'payment.completed',
  'stock.low',
  'stock.updated',
  'account.created',
  'product.updated',
  'notification.sent',
];

/** Crée les topics manquants (évite "does not host this topic-partition"). */
export async function ensureKafkaTopics(kafka, topics = MARKETPLACE_TOPICS) {
  if (!kafka) return;
  const admin = kafka.admin();
  try {
    await admin.connect();
    const existing = await admin.listTopics();
    const missing = topics.filter((t) => !existing.includes(t));
    if (missing.length) {
      await admin.createTopics({
        topics: missing.map((topic) => ({ topic, numPartitions: 1, replicationFactor: 1 })),
        waitForLeaders: true,
      });
      console.log('[kafka] topics créés:', missing.join(', '));
    }
  } catch (e) {
    console.warn('[kafka] ensureKafkaTopics:', e.message);
  } finally {
    await admin.disconnect().catch(() => {});
  }
}
