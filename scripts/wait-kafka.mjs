import { Kafka } from 'kafkajs';
import { waitForKafka } from './kafka-port.mjs';
import { ensureKafkaTopics, MARKETPLACE_TOPICS } from '../shared/kafka.mjs';

const host = process.env.KAFKA_HOST || '127.0.0.1';
const port = Number(process.env.KAFKA_PORT || 9092);
const maxAttempts = Number(process.env.KAFKA_WAIT_ATTEMPTS || 30);

console.log(`En attente de Kafka sur ${host}:${port}…`);

const ready = await waitForKafka({
  host,
  port,
  maxAttempts,
  onAttempt: (i, max) => console.log(`  tentative ${i}/${max}…`),
});

if (ready) {
  const brokers = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',').map((b) => b.trim());
  const kafka = new Kafka({ clientId: 'kafka-wait', brokers });
  await ensureKafkaTopics(kafka, MARKETPLACE_TOPICS);
  console.log('Kafka est prêt (topics OK).');
  process.exit(0);
}

console.error('Kafka non joignable. Lancez : npm run kafka:down puis npm run kafka:up');
process.exit(1);
