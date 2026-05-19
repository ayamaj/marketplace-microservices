/**
 * Installe et démarre Apache Kafka 4.x (KRaft) en local — sans Docker.
 * Prérequis : Java 17+ dans le PATH (java -version).
 */
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { createWriteStream } from 'node:fs';
import {
  ROOT,
  KAFKA_VERSION,
  mountSubst,
  buildKafkaPaths,
} from './kafka-native-paths.mjs';
import { checkKafkaPort, waitForKafka } from './kafka-port.mjs';
import { spawnBroker, findListenerPid } from './kafka-start-broker.mjs';

const isWin = process.platform === 'win32';

function log(msg) {
  console.log(`[kafka-native] ${msg}`);
}

let P = buildKafkaPaths(ROOT);

function refreshPaths() {
  const workRoot = mountSubst(log);
  P = buildKafkaPaths(workRoot);
}

function kafkaEnv() {
  return { ...process.env, KAFKA_HOME: P.KAFKA_DIR };
}

function execKafkaScript(scriptBase, args = [], opts = {}) {
  const script = path.join(P.binDir, isWin ? `${scriptBase}.bat` : `${scriptBase}.sh`);
  if (!fs.existsSync(script)) {
    throw new Error(`Script Kafka introuvable : ${script}`);
  }
  const parts = [script, ...args].map((p) => `"${String(p).replace(/"/g, '""')}"`);
  return execSync(parts.join(' '), {
    encoding: 'utf8',
    cwd: P.KAFKA_DIR,
    shell: true,
    env: kafkaEnv(),
    ...opts,
  });
}

function ensureJava() {
  try {
    const out = execSync('java -version', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    log(`Java détecté : ${out.split('\n')[0] || 'ok'}`);
    return true;
  } catch {
    console.error(
      '\n❌ Java introuvable. Installez Java 17+ :\n' +
        '   https://adoptium.net/ puis ajoutez java au PATH.\n' +
        '   Vérifiez avec : java -version\n'
    );
    return false;
  }
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const file = createWriteStream(dest);
    const req = https.get(url, (res) => {
      if (res.statusCode === 302 || res.statusCode === 301) {
        file.close();
        return download(res.headers.location, dest).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        reject(new Error(`Téléchargement échoué : HTTP ${res.statusCode}`));
        return;
      }
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve()));
    });
    req.on('error', reject);
  });
}

async function extractArchive() {
  fs.mkdirSync(P.TOOLS, { recursive: true });
  log('Extraction de Kafka (peut prendre 1–2 min)…');
  execSync(`tar -xzf "${P.ARCHIVE}" -C "${P.TOOLS}"`, { stdio: 'inherit', shell: isWin });
  fs.unlinkSync(P.ARCHIVE);
}

function removeOldInstall() {
  const toolsOnDisk = path.join(ROOT, 'tools', 'kafka');
  if (!fs.existsSync(toolsOnDisk)) return;
  const installed = fs.existsSync(path.join(toolsOnDisk, 'version.txt'))
    ? fs.readFileSync(path.join(toolsOnDisk, 'version.txt'), 'utf8').trim()
    : 'inconnue';
  const kafkaDirOnDisk = path.join(toolsOnDisk, `kafka_2.13-${KAFKA_VERSION}`);
  if (installed === KAFKA_VERSION && fs.existsSync(path.join(kafkaDirOnDisk, 'bin'))) return;
  log(`Suppression de l’installation Kafka ${installed} (mise à jour vers ${KAFKA_VERSION})…`);
  try {
    const pidFile = path.join(toolsOnDisk, 'kafka.pid');
    if (fs.existsSync(pidFile)) {
      const pid = Number(fs.readFileSync(pidFile, 'utf8'));
      if (pid) process.kill(pid);
    }
  } catch {
    /* */
  }
  fs.rmSync(toolsOnDisk, { recursive: true, force: true });
}

async function ensureKafkaInstalled() {
  removeOldInstall();
  refreshPaths();
  if (fs.existsSync(path.join(P.KAFKA_DIR, 'bin'))) {
    log(`Kafka ${KAFKA_VERSION} déjà installé dans tools/kafka/`);
    return;
  }
  log(`Téléchargement Apache Kafka ${KAFKA_VERSION} (~126 Mo)…`);
  let lastErr;
  for (const url of P.DOWNLOAD_URLS) {
    try {
      log(`  → ${url}`);
      await download(url, P.ARCHIVE);
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      if (fs.existsSync(P.ARCHIVE)) fs.unlinkSync(P.ARCHIVE);
    }
  }
  if (lastErr) throw lastErr;
  await extractArchive();
  refreshPaths();
  if (!fs.existsSync(path.join(P.KAFKA_DIR, 'bin'))) {
    throw new Error(`Dossier Kafka attendu introuvable : ${P.KAFKA_DIR}`);
  }
  fs.writeFileSync(P.VERSION_FILE, KAFKA_VERSION, 'utf8');
  log('Installation terminée.');
}

function writeServerConfig() {
  fs.mkdirSync(P.TOOLS, { recursive: true });
  const dataDir = path.join(P.TOOLS, 'data').replace(/\\/g, '/');
  const content = `# Config KRaft locale — généré par kafka-native-up.mjs
process.roles=broker,controller
node.id=1
controller.quorum.voters=1@localhost:9093
listeners=PLAINTEXT://0.0.0.0:9092,CONTROLLER://0.0.0.0:9093
advertised.listeners=PLAINTEXT://localhost:9092
listener.security.protocol.map=CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
controller.listener.names=CONTROLLER
inter.broker.listener.name=PLAINTEXT
log.dirs=${dataDir}
num.partitions=3
offsets.topic.replication.factor=1
transaction.state.log.replication.factor=1
transaction.state.log.min.isr=1
group.initial.rebalance.delay.ms=0
auto.create.topics.enable=true
`;
  fs.writeFileSync(P.SERVER_CONFIG, content, 'utf8');
}

function hasValidKraftStorage() {
  const dataDir = path.join(P.TOOLS, 'data');
  if (!fs.existsSync(dataDir)) return false;
  const stack = [dataDir];
  while (stack.length) {
    const dir = stack.pop();
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (name === 'meta.properties' && fs.statSync(full).isFile()) return true;
      if (fs.statSync(full).isDirectory()) stack.push(full);
    }
  }
  return false;
}

function formatKraft() {
  const dataDir = path.join(P.TOOLS, 'data');
  if (hasValidKraftStorage()) {
    log('Stockage KRaft déjà formaté.');
    return;
  }
  if (fs.existsSync(dataDir)) {
    log('Données KRaft invalides — réinitialisation…');
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  if (fs.existsSync(P.META_FILE)) fs.unlinkSync(P.META_FILE);
  log('Formatage du stockage KRaft (première fois)…');
  const lines = execKafkaScript('kafka-storage', ['random-uuid'])
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const uuid =
    lines.find((l) => /^[A-Za-z0-9_-]{10,}$/.test(l) && !l.includes(' ')) || lines.at(-1);
  if (!uuid || !/^[A-Za-z0-9_-]{10,}$/.test(uuid)) {
    throw new Error(`ID cluster KRaft invalide : ${lines.join(' | ')}`);
  }
  execKafkaScript('kafka-storage', ['format', '-t', uuid, '-c', P.SERVER_CONFIG], { stdio: 'inherit' });
  fs.writeFileSync(P.META_FILE, uuid, 'utf8');
  log('KRaft formaté.');
}

function clearStalePid() {
  try {
    if (fs.existsSync(P.PID_FILE)) fs.unlinkSync(P.PID_FILE);
  } catch {
    /* */
  }
}

function stopRecordedPid() {
  if (!fs.existsSync(P.PID_FILE)) return;
  const pid = Number(fs.readFileSync(P.PID_FILE, 'utf8'));
  if (!pid) {
    clearStalePid();
    return;
  }
  try {
    if (isWin) {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGTERM');
    }
  } catch {
    /* process déjà arrêté */
  }
  clearStalePid();
}

async function startBroker() {
  if (await checkKafkaPort()) {
    log('Broker déjà accessible sur localhost:9092.');
    return;
  }
  stopRecordedPid();

  log('Démarrage du broker sur localhost:9092…');
  refreshPaths();
  const child = isWin
    ? spawnBroker({ env: kafkaEnv() })
    : spawnBroker({ env: kafkaEnv() });
  child.unref();

  const ready = await waitForKafka({
    maxAttempts: 45,
    onAttempt: (i) => log(`  attente broker… ${i}/45`),
  });
  const javaPid = findListenerPid();
  if (javaPid) fs.writeFileSync(P.PID_FILE, String(javaPid), 'utf8');

  if (!ready) {
    console.error(
      '\n❌ Kafka n’écoute pas sur localhost:9092.\n' +
        '   Consultez tools/kafka/kafka.err.log puis relancez : npm run kafka:down && npm run kafka:up\n'
    );
    process.exit(1);
  }
  log(`Broker prêt sur localhost:9092${javaPid ? ` (PID ${javaPid})` : ''} — npm run dev:kafka`);
}

async function main() {
  if (!ensureJava()) process.exit(1);
  refreshPaths();

  if (await checkKafkaPort()) {
    log('Kafka est déjà actif sur localhost:9092.');
    process.exit(0);
  }

  if (fs.existsSync(P.PID_FILE)) {
    log('Fichier PID présent mais broker arrêté — nettoyage…');
    stopRecordedPid();
  }

  await ensureKafkaInstalled();
  refreshPaths();
  writeServerConfig();
  formatKraft();
  await startBroker();
}

main().catch((e) => {
  console.error('[kafka-native]', e.message || e);
  process.exit(1);
});
