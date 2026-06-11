import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { platform } from 'node:os';
import { info, warn, error } from './ui.mjs';

const isWin = platform() === 'win32';

function readEnvVar(envPath, key) {
  if (!existsSync(envPath)) return undefined;
  const content = readFileSync(envPath, 'utf8');
  const match = content.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim() : undefined;
}

function runPnpm(args, cwd, extraEnv = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn('pnpm', args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: isWin,
      env: { ...process.env, ...extraEnv },
    });
    let stdout = '', stderr = '';
    child.stdout?.on('data', d => { stdout += d.toString(); });
    child.stderr?.on('data', d => { stderr += d.toString(); });
    child.on('close', code => {
      resolve({
        ok: code === 0,
        output: stdout,
        error: code !== 0 ? stderr : undefined,
        elapsedMs: Date.now() - t0,
      });
    });
    child.on('error', err => {
      resolve({ ok: false, output: '', error: err.message, elapsedMs: Date.now() - t0 });
    });
  });
}

async function checkMigrateStatus(root, databaseUrl) {
  const result = await runPnpm(
    ['--filter', '@ga10/web', 'prisma', 'migrate', 'status', '--schema=apps/web/prisma/schema.prisma'],
    root,
    { DATABASE_URL: databaseUrl }
  );
  return result;
}

async function runMigrations({ root }) {
  const envPath = resolve(root, '.env');
  const databaseUrl = readEnvVar(envPath, 'DATABASE_URL');

  if (!databaseUrl) {
    warn('DATABASE_URL no encontrada en .env. Las migraciones se saltarán.');
    return { ok: false, output: 'DATABASE_URL no encontrada', error: 'Falta DATABASE_URL en .env' };
  }

  info('Verificando estado de migraciones...');

  const status = await checkMigrateStatus(root, databaseUrl);

  let cmd, args;
  if (status.ok) {
    info('Migraciones ya aplicadas — usando migrate deploy (idempotente)');
    cmd = 'deploy';
    args = ['--filter', '@ga10/web', 'prisma', 'migrate', 'deploy', '--schema=apps/web/prisma/schema.prisma'];
  } else {
    const output = status.output + (status.error || '');
    if (/drift detected|no migration found|database ".+" does not exist/i.test(output)) {
      info('Base de datos nueva o con drift — aplicando migraciones con migrate dev');
      cmd = 'dev';
      args = ['--filter', '@ga10/web', 'prisma', 'migrate', 'dev', '--name', 'bootstrap-init', '--schema=apps/web/prisma/schema.prisma'];
    } else {
      warn('Estado de migraciones no claro. Intentando migrate deploy...');
      cmd = 'deploy';
      args = ['--filter', '@ga10/web', 'prisma', 'migrate', 'deploy', '--schema=apps/web/prisma/schema.prisma'];
    }
  }

  info(`Ejecutando: pnpm ${args.join(' ')}`);
  const result = await runPnpm(args, root, { DATABASE_URL: databaseUrl });

  if (!result.ok) {
    error(`Migración falló: ${result.error || result.output}`);
    warn('Puedes ejecutar manualmente: pnpm --filter @ga10/web prisma migrate dev');
  } else {
    info(`Migraciones aplicadas en ${result.elapsedMs}ms`);
  }

  return result;
}

async function runSeed({ root, choice }) {
  if (choice === 'skip') {
    return { ok: true, output: 'skipped' };
  }

  const envPath = resolve(root, '.env');
  const databaseUrl = readEnvVar(envPath, 'DATABASE_URL');

  if (!databaseUrl) {
    warn('DATABASE_URL no encontrada en .env. El seed se saltará.');
    return { ok: false, output: 'DATABASE_URL no encontrada' };
  }

  const seedCmd = choice === 'full'
    ? ['--filter', '@ga10/web', 'db:seed']
    : ['--filter', '@ga10/web', 'db:seed:users-roles'];

  info(`Ejecutando seed: ${choice === 'full' ? 'seed completo' : '5 usuarios de prueba'}`);
  const result = await runPnpm(seedCmd, root, { DATABASE_URL: databaseUrl });

  if (!result.ok) {
    warn(`Seed falló: ${result.error || result.output}. Continuando...`);
  } else {
    info(`Seed completado en ${result.elapsedMs}ms`);
    if (choice === 'users-roles') {
      info('Usuarios sembrados: super_admin, admin, editor, viewer, beneficiary — password: sample');
    }
  }

  return result;
}

export { runMigrations, runSeed };
