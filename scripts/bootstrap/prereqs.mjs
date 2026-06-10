import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:net';
import { platform } from 'node:os';

const execFileP = promisify(execFile);
const EXEC_TIMEOUT = 5000;
const isWin = platform() === 'win32';
const isMac = platform() === 'darwin';
const isLinux = platform() === 'linux';

function parseSemver(v) {
  if (!v) return null;
  const m = String(v).match(/v?(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3] };
}

function satisfies(major, minMajor) {
  return major >= minMajor;
}

async function execCmd(cmd, args, opts = {}) {
  const shell = isWin;
  try {
    const { stdout, stderr, exitCode } = await execFileP(cmd, args, {
      timeout: EXEC_TIMEOUT,
      shell,
      ...opts,
    });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim(), exitCode: 0 };
  } catch (err) {
    return { ok: false, stdout: err.stdout?.trim() || '', stderr: err.stderr?.trim() || '', exitCode: err.code || 1 };
  }
}

async function checkNode() {
  const result = await execCmd('node', ['-v']);
  if (!result.ok) {
    return {
      ok: false, version: undefined,
      required: '>= 22',
      fix: isMac ? 'Instala Node 22 desde https://nodejs.org o vía `brew install node@22`' :
            isWin ? 'Descarga Node 22 LTS desde https://nodejs.org y reinicia la terminal' :
            'Instala Node 22 vía nvm: `curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash && nvm install 22`',
    };
  }
  const ver = parseSemver(result.stdout);
  const ok = ver && satisfies(ver.major, 22);
  return {
    ok, version: result.stdout,
    required: '>= 22',
    fix: ok ? undefined : 'Versión de Node demasiado antigua. Actualiza a Node 22+',
  };
}

async function checkPnpm() {
  const result = await execCmd('pnpm', ['-v']);
  if (!result.ok) {
    return {
      ok: false, version: undefined,
      required: '>= 9',
      fix: isMac ? '`brew install pnpm`' :
            isWin ? '`npm install -g pnpm@9` (PowerShell como admin)' :
            '`npm install -g pnpm@9`',
    };
  }
  const ver = parseSemver(result.stdout);
  const ok = ver && satisfies(ver.major, 9);
  return {
    ok, version: result.stdout,
    required: '>= 9',
    fix: ok ? undefined : 'Versión de pnpm demasiado antigua. Actualiza a pnpm 9+',
  };
}

async function checkDocker() {
  const result = await execCmd('docker', ['version', '--format', '{{.Server.Version}}']);
  if (!result.ok) {
    return {
      ok: false, version: undefined, running: false,
      required: '>= 24',
      fix: isMac ? 'Instala Docker Desktop: https://www.docker.com/products/docker-desktop/' :
            isWin ? 'Instala Docker Desktop con WSL2 backend: https://www.docker.com/products/docker-desktop/' :
            'Instala Docker Engine: https://docs.docker.com/engine/install/',
    };
  }
  const ver = parseSemver(result.stdout);
  const ok = ver && satisfies(ver.major, 24);

  const infoResult = await execCmd('docker', ['info'], { timeout: 5000 });
  const running = infoResult.exitCode === 0;

  return {
    ok: ok && running, version: result.stdout, running,
    required: '>= 24 y corriendo',
    fix: running ? (ok ? undefined : 'Docker demasiado antiguo. Actualiza a Docker 24+') :
           isMac ? 'Docker Desktop no está corriendo. Inicia Docker Desktop y reintenta.' :
           isWin ? 'Docker Desktop no está corriendo. Inicia Docker Desktop y reintenta.' :
           isLinux ? 'Docker daemon no está corriendo. Ejecuta: sudo systemctl start docker' :
                     'Docker no está corriendo. Inicia el servicio de Docker.',
  };
}

async function checkCompose() {
  const result = await execCmd('docker', ['compose', 'version', '--short']);
  if (!result.ok) {
    return {
      ok: false, version: undefined,
      required: '>= 2',
      fix: 'Docker Compose v2 no encontrado. Viene con Docker Desktop / Engine moderno. Actualiza Docker.',
    };
  }
  const ver = parseSemver(result.stdout);
  const ok = ver && ver.major >= 2;
  return {
    ok, version: result.stdout,
    required: '>= 2',
    fix: ok ? undefined : 'Docker Compose v1 detectado. Actualiza a Docker Compose v2.',
  };
}

async function checkOpenssl() {
  const result = await execCmd('openssl', ['version']);
  if (!result.ok) {
    return {
      ok: false, version: undefined,
      required: 'cualquiera',
      fix: isMac ? 'OpenSSL viene preinstalado en macOS. Si falta, instala con `brew install openssl`' :
            isWin ? 'OpenSSL viene preinstalado con Git for Windows. Verifica que git-bash tenga openssl en PATH.' :
            'Instala openssl: sudo apt install -y openssl (Debian/Ubuntu) o equivalente en tu distro.',
    };
  }
  return { ok: true, version: result.stdout, required: 'cualquiera', fix: undefined };
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', () => resolve(false));
    srv.listen(port, '0.0.0.0', () => {
      srv.close(() => resolve(true));
    });
  });
}

async function checkPorts(ports) {
  const portList = Object.values(ports);
  const busy = [];
  const results = await Promise.all(portList.map(async (p) => ({ port: p, free: await isPortFree(p) })));
  for (const { port, free } of results) {
    if (!free) busy.push(port);
  }
  const ok = busy.length === 0;
  const busyDisplay = busy.length > 0 ? busy.join(', ') : 'todos libres';
  return {
    ok,
    busy,
    version: busyDisplay,
    required: portList,
    fix: ok ? undefined : `Los siguientes puertos están en uso: ${busy.join(', ')}. Libéralos antes de continuar o usa \`node scripts/kill-ports.mjs\` para los puertos del dev server (3650, 4400).`,
  };
}

function checkMemory(totalMemGb) {
  const ok = totalMemGb >= 4;
  return {
    ok,
    totalGb: totalMemGb,
    required: '>= 4 GB',
    fix: ok ? undefined : `RAM insuficiente (${totalMemGb} GB). Se recomiendan al menos 4 GB. Cierra otras aplicaciones o configura WSL2 con más memoria en .wslconfig: memory=4GB`,
  };
}

async function checkPrereqs({ osInfo, ports }) {
  const [node, pnpm, docker, compose, openssl, memory, portsCheck] = await Promise.all([
    checkNode(),
    checkPnpm(),
    checkDocker(),
    checkCompose(),
    checkOpenssl(),
    Promise.resolve(checkMemory(osInfo.totalMemGb)),
    checkPorts(ports),
  ]);

  const blockers = [];
  for (const [name, result] of [['Node', node], ['pnpm', pnpm], ['Docker', docker], ['Docker Compose', compose]]) {
    if (!result.ok) blockers.push(`${name}: ${result.fix}`);
  }

  const warns = [];
  if (!memory.ok) warns.push(`Memoria: ${memory.fix}`);
  if (!openssl.ok) warns.push(`OpenSSL: ${openssl.fix}`);
  if (!portsCheck.ok) warns.push(`Puertos: ${portsCheck.fix}`);

  return {
    node, pnpm, docker, compose, openssl, memory, ports: portsCheck,
    get failed() { return blockers.length > 0; },
    get blockers() { return blockers; },
    get warns() { return warns; },
  };
}

export { checkPrereqs, checkNode, checkPnpm, checkDocker, checkCompose, checkOpenssl };
