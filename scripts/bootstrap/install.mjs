import { spawn } from 'node:child_process';
import { stat, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { platform } from 'node:os';
import { info, warn } from './ui.mjs';

const isWin = platform() === 'win32';

async function getLockHash(lockPath) {
  try {
    const content = await readFile(lockPath, 'utf8');
    return createHash('sha256').update(content).digest('hex').slice(0, 16);
  } catch {
    return null;
  }
}

async function isModulesCorrupted(nodeModulesPath) {
  try {
    await stat(join(nodeModulesPath, '.pnpm'));
    return false;
  } catch {
    return existsSync(nodeModulesPath);
  }
}

function execInstall(root) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn('pnpm', ['install', '--frozen-lockfile'], {
      cwd: root,
      stdio: 'inherit',
      shell: isWin,
    });
    child.on('close', code => {
      resolve({ ok: code === 0, elapsedMs: Date.now() - t0 });
    });
    child.on('error', err => {
      resolve({ ok: false, elapsedMs: Date.now() - t0, error: err.message });
    });
  });
}

async function runInstallSkipped(reason) {
  return { ok: true, skipped: true, reason };
}

async function runInstall({ root, skipInstall }) {
  if (skipInstall) {
    return runInstallSkipped('--skip-install');
  }

  const nodeModulesPath = resolve(root, 'node_modules');
  const lockPath = resolve(root, 'pnpm-lock.yaml');

  if (!existsSync(lockPath)) {
    info('pnpm-lock.yaml no encontrado -- instalando desde cero');
    return execInstall(root);
  }

  if (existsSync(nodeModulesPath)) {
    const corrupted = await isModulesCorrupted(nodeModulesPath);
    if (!corrupted) {
      const lockHash = await getLockHash(lockPath);
      const markerPath = join(nodeModulesPath, '.bootstrap-lock-hash');
      let prevHash = null;
      try {
        prevHash = (await readFile(markerPath, 'utf8')).trim();
      } catch {}
      if (prevHash === lockHash) {
        return runInstallSkipped('lockfile sin cambios');
      }
    } else {
      warn('node_modules parece corrupto -- reinstalando...');
    }
  }

  info('Instalando dependencias con pnpm (esto puede tardar varios minutos)...');
  const result = await execInstall(root);

  if (result.ok) {
    const lockHash = await getLockHash(lockPath);
    if (lockHash) {
      try {
        const { writeFile } = await import('node:fs/promises');
        await writeFile(join(nodeModulesPath, '.bootstrap-lock-hash'), lockHash, 'utf8');
      } catch {}
    }
  }

  return result;
}

export { runInstall };
