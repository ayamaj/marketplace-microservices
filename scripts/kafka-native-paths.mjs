/**
 * Chemins Kafka natif. Sur Windows, mappe K: → racine du projet (subst)
 * pour éviter les erreurs « ligne trop longue » et les espaces dans le chemin.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(__dirname, '..');
export const WIN_SUBST_DRIVE = 'K:';
export const KAFKA_VERSION = '4.0.2';
export const SCALA_VERSION = '2.13';

const isWin = process.platform === 'win32';

export function mountSubst(log = () => {}) {
  if (!isWin) return ROOT;
  try {
    const list = execSync('subst', { encoding: 'utf8', shell: true });
    const mapped = list
      .split(/\r?\n/)
      .some((line) => line.toUpperCase().startsWith(WIN_SUBST_DRIVE) && line.includes(ROOT));
    if (!mapped) {
      execSync(`subst ${WIN_SUBST_DRIVE} "${ROOT}"`, { shell: true });
      log(`Windows : ${WIN_SUBST_DRIVE} → racine du projet`);
    }
    return `${WIN_SUBST_DRIVE}\\`;
  } catch (e) {
    log(`Windows : subst indisponible (${e.message}) — chemins complets.`);
    return ROOT;
  }
}

export function unmountSubst() {
  if (!isWin) return;
  try {
    execSync(`subst ${WIN_SUBST_DRIVE} /d`, { shell: true, stdio: 'ignore' });
  } catch {
    /* */
  }
}

export function buildKafkaPaths(workRoot) {
  const TOOLS = path.join(workRoot, 'tools', 'kafka');
  const KAFKA_DIR = path.join(TOOLS, `kafka_${SCALA_VERSION}-${KAFKA_VERSION}`);
  const isWinPlatform = isWin;
  const binDir = path.join(KAFKA_DIR, 'bin', isWinPlatform ? 'windows' : '');
  return {
    workRoot,
    TOOLS,
    KAFKA_DIR,
    binDir,
    PID_FILE: path.join(TOOLS, 'kafka.pid'),
    META_FILE: path.join(TOOLS, 'kraft-formatted'),
    VERSION_FILE: path.join(TOOLS, 'version.txt'),
    SERVER_CONFIG: path.join(TOOLS, 'server.properties'),
    ARCHIVE: path.join(TOOLS, 'kafka.tgz'),
    serverBat: path.join(binDir, isWinPlatform ? 'kafka-server-start.bat' : 'kafka-server-start.sh'),
    DOWNLOAD_URLS: [
      `https://downloads.apache.org/kafka/${KAFKA_VERSION}/kafka_${SCALA_VERSION}-${KAFKA_VERSION}.tgz`,
      `https://archive.apache.org/dist/kafka/${KAFKA_VERSION}/kafka_${SCALA_VERSION}-${KAFKA_VERSION}.tgz`,
      `https://dlcdn.apache.org/kafka/${KAFKA_VERSION}/kafka_${SCALA_VERSION}-${KAFKA_VERSION}.tgz`,
    ],
  };
}
