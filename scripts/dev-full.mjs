/**
 * Démarre Kafka (natif sans Docker, sinon Docker) puis la pile avec KAFKA_ENABLED=true.
 */
import { execSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function dockerAvailable() {
  try {
    execSync('docker info', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function runNodeScript(name) {
  execSync(`node scripts/${name}`, { stdio: 'inherit', cwd: root });
}

async function waitKafka() {
  await import('./wait-kafka.mjs');
}

function runNpmScript(script) {
  return new Promise((resolve, reject) => {
    const child = spawn('npm', ['run', script], {
      cwd: root,
      stdio: 'inherit',
      shell: true,
      env: process.env,
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`npm run ${script} → code ${code}`));
    });
  });
}

async function main() {
  let kafkaOk = false;

  try {
    console.log('→ Kafka natif (sans Docker)…');
    runNodeScript('kafka-native-up.mjs');
    await waitKafka();
    kafkaOk = true;
    console.log('Kafka natif prêt.\n');
  } catch (e) {
    console.warn('Kafka natif :', e.message || e);
  }

  if (!kafkaOk && dockerAvailable()) {
    try {
      console.log('→ Kafka via Docker…');
      execSync('docker compose up -d kafka', { stdio: 'inherit', cwd: root });
      await waitKafka();
      kafkaOk = true;
      console.log('Kafka Docker prêt.\n');
    } catch (e) {
      console.warn('Kafka Docker :', e.message || e);
    }
  }

  if (!kafkaOk) {
    console.warn('\n⚠ Kafka indisponible — démarrage sans broker (mode REST).\n');
    await runNpmScript('dev');
    return;
  }

  await runNpmScript('dev:kafka');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
