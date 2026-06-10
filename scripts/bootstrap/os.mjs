import { platform, arch, release, cpus, totalmem, userInfo } from 'node:os';
import { readFile } from 'node:fs/promises';

const isWin = platform() === 'win32';
const isMac = platform() === 'darwin';
const isLin = platform() === 'linux';

async function isWsl() {
  if (!isLin) return false;
  try {
    const content = await readFile('/proc/version', 'utf8').catch(() => '');
    return /microsoft/i.test(content) || /wsl/i.test(content);
  } catch {
    return false;
  }
}

async function readOsRelease() {
  try {
    const content = await readFile('/etc/os-release', 'utf8');
    const match = content.match(/PRETTY_NAME="([^"]+)"/);
    return match ? match[1] : release();
  } catch {
    return release();
  }
}

async function detectOs() {
  const kind = platform();
  const archKind = arch();
  const wsl = await isWsl();
  const osRelease = await readOsRelease();
  const cpuCount = cpus().length;
  const memGb = Math.round(totalmem() / (1024 ** 3) * 10) / 10;

  let label;
  if (isMac) {
    label = `macOS ${osRelease} (${archKind})`;
  } else if (isWin) {
    label = `Windows ${osRelease} (${archKind})`;
  } else if (wsl) {
    label = `WSL2 ${osRelease} (${archKind})`;
  } else {
    label = `${osRelease} (${archKind})`;
  }

  let dockerHint;
  if (isMac) {
    dockerHint = 'Docker Desktop o colima';
  } else if (isWin) {
    dockerHint = 'Docker Desktop con WSL2 backend';
  } else if (wsl) {
    dockerHint = 'Docker Desktop desde Windows o Docker Engine dentro de WSL';
  } else {
    dockerHint = 'Docker Engine (systemd) o Docker Desktop';
  }

  return {
    kind,
    arch: archKind,
    label,
    isWsl: wsl,
    isMac,
    isWin,
    isLinux: isLin,
    release: osRelease,
    cpuCount,
    totalMemGb: memGb,
    dockerHint,
  };
}

function getDefaultDevName() {
  try {
    return userInfo().username || 'dev';
  } catch {
    return 'dev';
  }
}

export { detectOs, isWsl, getDefaultDevName };
