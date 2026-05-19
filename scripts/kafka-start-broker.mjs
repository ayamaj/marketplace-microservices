import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { buildKafkaPaths, mountSubst } from './kafka-native-paths.mjs';

const isWin = process.platform === 'win32';
const workRoot = mountSubst(() => {});
const P = buildKafkaPaths(workRoot);

export function writeBrokerLauncher() {
  const launcher = path.join(P.TOOLS, 'start-broker.cmd');
  const content = `@echo off
setlocal
set "KAFKA_HOME=${P.KAFKA_DIR}"
cd /d "${P.KAFKA_DIR}"
call "${P.serverBat}" "${P.SERVER_CONFIG}"
`;
  fs.mkdirSync(P.TOOLS, { recursive: true });
  fs.writeFileSync(launcher, content, 'utf8');
  return launcher;
}

export function spawnBroker({ out, err, env }) {
  if (!isWin) {
    return spawn(P.serverBat, [P.SERVER_CONFIG], {
      cwd: P.KAFKA_DIR,
      detached: true,
      stdio: ['ignore', out, err],
      env,
    });
  }

  const launcher = writeBrokerLauncher();
  return spawn('cmd.exe', ['/c', 'start', '/b', 'cmd', '/c', launcher], {
    cwd: P.TOOLS,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env,
  });
}

export function findListenerPid(port = 9092) {
  if (!isWin) return null;
  try {
    const out = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8', shell: true });
    for (const line of out.split(/\r?\n/)) {
      if (!line.includes('LISTENING')) continue;
      const pid = Number(line.trim().split(/\s+/).pop());
      if (pid > 0) return pid;
    }
  } catch {
    /* */
  }
  return null;
}
