import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { createConnection } from 'node:net';
import { promisify } from 'node:util';
import { platform } from 'node:os';
import { c, info, warn, error } from './ui.mjs';

const isWin = platform() === 'win32';

const execFileP = promisify((cmd, args, opts, cb) => {
  const child = spawn(cmd, args, opts);
  let stdout = '', stderr = '';
  child.stdout?.on('data', d => { stdout += d.toString(); });
  child.stderr?.on('data', d => { stderr += d.toString(); });
  child.on('close', code => cb(null, { stdout, stderr, exitCode: code || 0 }));
  child.on('error', err => cb(err));
});

function dockerCmd(args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: isWin,
      cwd,
    });
    let stdout = '', stderr = '';
    child.stdout?.on('data', d => { stdout += d.toString(); });
    child.stderr?.on('data', d => { stderr += d.toString(); });
    child.on('close', code => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`docker ${args.join(' ')} failed: ${stderr || stdout}`));
    });
    child.on('error', err => reject(err));
  });
}

function tcpProbe(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const sock = createConnection({ host, port });
    const timer = setTimeout(() => { try { sock.destroy(); } catch {} resolve(false); }, timeoutMs);
    sock.on('connect', () => { clearTimeout(timer); try { sock.destroy(); } catch {} resolve(true); });
    sock.on('error', () => { clearTimeout(timer); try { sock.destroy(); } catch {} resolve(false); });
    sock.on('timeout', () => { clearTimeout(timer); try { sock.destroy(); } catch {} resolve(false); });
  });
}

async function startDocker({ root, profiles }) {
  info('Levantando Docker stack...');

  const args = ['compose', '-f', 'docker-compose.yml'];

  const profileList = [];
  if (profiles.clamav) profileList.push('clamav');
  if (profiles.langfuse) profileList.push('langfuse');
  if (profiles.tempo) profileList.push('tempo');
  if (profiles.nginx) profileList.push('nginx');

  for (const p of profileList) {
    args.push('--profile', p);
  }

  args.push('up', '-d', '--remove-orphans');

  const services = ['postgres', 'redis', 'minio', 'minio-init', 'mailpit', 'adminer'];
  if (profiles.langfuse) services.push('langfuse');
  if (profiles.tempo) { services.push('tempo', 'grafana'); }
  if (profiles.clamav) services.push('clamav');
  if (profiles.nginx) services.push('nginx');

  args.push(...services);

  info(`Ejecutando: docker ${args.join(' ')}`);
  await dockerCmd(args, root);
}

async function waitHealthy({ ports, profiles, timeoutMs = 120_000, onProgress }) {
  const deadline = Date.now() + timeoutMs;

  const checks = [
    { name: 'postgres', host: '127.0.0.1', port: ports.postgres, interval: 2000, maxWait: 30_000 },
    { name: 'redis', host: '127.0.0.1', port: ports.redis, interval: 2000, maxWait: 25_000 },
    { name: 'minio', host: '127.0.0.1', port: ports.minioApi, interval: 3000, maxWait: 60_000 },
    { name: 'mailpit', host: '127.0.0.1', port: ports.mailpitUi, interval: 3000, maxWait: 30_000 },
  ];

  if (profiles.langfuse) {
    checks.push({ name: 'langfuse', host: '127.0.0.1', port: ports.langfuse, interval: 3000, maxWait: 60_000 });
  }
  if (profiles.tempo) {
    checks.push({ name: 'tempo', host: '127.0.0.1', port: 4318, interval: 3000, maxWait: 30_000 });
    checks.push({ name: 'grafana', host: '127.0.0.1', port: ports.grafana, interval: 3000, maxWait: 30_000 });
  }
  if (profiles.clamav) {
    checks.push({ name: 'clamav', host: '127.0.0.1', port: ports.clamav, interval: 5000, maxWait: 180_000 });
  }

  const results = {};
  let failedAt = undefined;

  for (const check of checks) {
    const start = Date.now();
    const maxAttempts = Math.floor(check.maxWait / check.interval);
    let attempt = 0;

    while (Date.now() < deadline && attempt < maxAttempts) {
      if (onProgress) onProgress(check.name, attempt + 1);
      const ok = await tcpProbe(check.host, check.port, 2000);
      if (ok) {
        results[check.name] = { ok: true, elapsedMs: Date.now() - start };
        break;
      }
      attempt++;
      if (attempt < maxAttempts) {
        await sleep(check.interval);
      }
    }

    if (!results[check.name]) {
      results[check.name] = { ok: false, elapsedMs: Date.now() - start };
      failedAt = check.name;
      if (!failedAt) failedAt = check.name;
    }
  }

  const allOk = Object.values(results).every(r => r.ok);
  return { ok: allOk, services: results, failedAt };
}

async function dockerLogs(service, root, tail = 30) {
  try {
    const child = spawn('docker', ['compose', '-f', 'docker-compose.yml', 'logs', service, '--tail', String(tail)], {
      stdio: 'inherit',
      shell: isWin,
      cwd: root,
    });
    await new Promise(res => child.on('close', res));
  } catch (err) {
    error(`No se pudieron obtener los logs de ${service}: ${err.message}`);
  }
}

export { startDocker, waitHealthy, dockerLogs, tcpProbe };
