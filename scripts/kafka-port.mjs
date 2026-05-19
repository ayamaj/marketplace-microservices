import net from 'node:net';

export function checkKafkaPort(host = process.env.KAFKA_HOST || '127.0.0.1', port = Number(process.env.KAFKA_PORT || 9092)) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.setTimeout(2000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

export async function waitForKafka({
  host = process.env.KAFKA_HOST || '127.0.0.1',
  port = Number(process.env.KAFKA_PORT || 9092),
  maxAttempts = Number(process.env.KAFKA_WAIT_ATTEMPTS || 30),
  delayMs = 2000,
  onAttempt,
} = {}) {
  for (let i = 1; i <= maxAttempts; i++) {
    if (await checkKafkaPort(host, port)) return true;
    onAttempt?.(i, maxAttempts);
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return false;
}
