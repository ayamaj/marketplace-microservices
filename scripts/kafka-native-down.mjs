/**
 * Arrête le broker Kafka natif démarré par kafka-native-up.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkKafkaPort } from './kafka-port.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PID_FILE = path.join(__dirname, '..', 'tools', 'kafka', 'kafka.pid');
const isWin = process.platform === 'win32';

function log(msg) {
  console.log(`[kafka-native] ${msg}`);
}

function killPid(pid) {
  if (!pid) return;
  try {
    if (isWin) {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGTERM');
    }
    log(`Processus arrêté (PID ${pid}).`);
  } catch (e) {
    log(`PID ${pid} : ${e.message}`);
  }
}

function killPort9092() {
  if (!isWin) return;
  try {
    const out = execSync('netstat -ano | findstr :9092', { encoding: 'utf8', shell: true });
    const pids = new Set();
    for (const line of out.split(/\r?\n/)) {
      if (!line.includes('LISTENING')) continue;
      const pid = Number(line.trim().split(/\s+/).pop());
      if (pid > 0) pids.add(pid);
    }
    for (const pid of pids) killPid(pid);
  } catch {
    /* rien sur 9092 */
  }
}

if (fs.existsSync(PID_FILE)) {
  killPid(Number(fs.readFileSync(PID_FILE, 'utf8')));
  try {
    fs.unlinkSync(PID_FILE);
  } catch {
    /* */
  }
} else {
  log('Aucun PID enregistré.');
}

if (await checkKafkaPort()) {
  log('Port 9092 encore utilisé — arrêt des processus…');
  killPort9092();
}

if (await checkKafkaPort()) {
  log('Kafka semble encore actif sur localhost:9092.');
} else {
  log('Kafka arrêté.');
}
