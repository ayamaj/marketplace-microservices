/**
 * Arrête Kafka natif et supprime tools/kafka/ (réinstall propre, ex. passage Kafka 3 → 4).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unmountSubst } from './kafka-native-paths.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const TOOLS = path.join(ROOT, 'tools', 'kafka');

spawnSync('node', [path.join(__dirname, 'kafka-native-down.mjs')], { cwd: ROOT, stdio: 'inherit' });
if (fs.existsSync(TOOLS)) {
  fs.rmSync(TOOLS, { recursive: true, force: true });
  console.log('[kafka-reset] Dossier tools/kafka/ supprimé.');
}
unmountSubst();
console.log('[kafka-reset] Relancez : npm run kafka:up');
