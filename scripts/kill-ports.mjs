#!/usr/bin/env node

import { execSync } from 'node:child_process';
import { kill } from 'node:process';

const PORTS = [3650, 4400];
const WAIT_MS = 3000;
const isWin = process.platform === 'win32';
const isLin = process.platform === 'linux';

function run(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf-8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return '';
  }
}

function netstatLines(port) {
  return run('netstat -ano').split('\n').filter(line => {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) return false;
    const pid = parseInt(parts.at(-1), 10);
    if (isNaN(pid)) return false;
    return parts.slice(1, -1).some(a => a.endsWith(`:${port}`));
  });
}

function collectPids(port) {
  const set = new Set();
  if (isWin) {
    for (const line of netstatLines(port)) {
      set.add(parseInt(line.trim().split(/\s+/).at(-1), 10));
    }
  } else {
    for (const pid of run(`lsof -ti :${port}`).split('\n')) {
      const n = parseInt(pid, 10);
      if (!isNaN(n)) set.add(n);
    }
    if (isLin) {
      for (const m of run(`ss -tlnp "sport = :${port}"`).matchAll(/pid=(\d+)/g)) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n)) set.add(n);
      }
    }
  }
  return [...set];
}

function showProcesses(port) {
  if (isWin) {
    for (const line of netstatLines(port)) {
      const parts = line.trim().split(/\s+/);
      const pid = parts.at(-1);
      const state = parts[3] ?? '?';
      const local = parts[1] ?? '?';
      const foreign = parts[2] ?? '?';
      const tag = state === 'LISTENING' ? '(LISTEN)' : `→ ${foreign}`;
      console.log(`  ${pid.padStart(7)}  ${state.padEnd(12)} ${local}  ${tag}`);
    }
  } else {
    const lsofOut = run(`lsof -i :${port}`);
    for (const line of lsofOut.split('\n').slice(1)) {
      const p = line.trim().split(/\s+/);
      if (p.length >= 9) console.log(`  ${p[0].padEnd(16)} ${p[1].padEnd(7)} ${p[8]}`);
    }
    if (isLin) {
      const knownPids = new Set();
      for (const line of lsofOut.split('\n').slice(1)) {
        const pid = parseInt(line.trim().split(/\s+/)[1], 10);
        if (!isNaN(pid)) knownPids.add(pid);
      }
      const ssOut = run(`ss -tlnp "sport = :${port}"`);
      for (const line of ssOut.split('\n').slice(1)) {
        const m = line.match(/users:\(\("([^"]*)",pid=(\d+)/);
        if (m) {
          const pid = parseInt(m[2], 10);
          if (!isNaN(pid) && !knownPids.has(pid)) {
            console.log(`  ${m[1].padEnd(16)} ${m[2].padEnd(7)} (LISTEN)`);
          }
        }
      }
    }
  }
}

// --- main ---
for (const port of PORTS) {
  const list = collectPids(port);
  if (list.length === 0) {
    console.log(`✓ Port ${port} — free`);
    continue;
  }

  console.log(`▸ Port ${port} — in use by:`);
  showProcesses(port);

  for (const pid of list) {
    try { kill(pid, isWin ? undefined : 'SIGTERM'); } catch { /* gone already */ }
  }

  await new Promise(r => setTimeout(r, WAIT_MS));

  const remaining = collectPids(port);
  if (remaining.length > 0) {
    console.log(`  ⚠ Graceful failed, escalating to SIGKILL:`);
    showProcesses(port);
    for (const pid of remaining) {
      try { kill(pid, isWin ? undefined : 'SIGKILL'); } catch {}
    }
    console.log('  ✓ Force-closed');
  } else {
    console.log('  ✓ Graceful shutdown OK');
  }
}
