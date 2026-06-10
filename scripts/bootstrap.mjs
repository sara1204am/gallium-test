#!/usr/bin/env node
// Gallium Bootstrap — Configura el entorno de desarrollo
// Uso: node scripts/bootstrap.mjs [opciones]  |  pnpm setup [opciones]
// Ver: node scripts/bootstrap.mjs --help

import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { argv, stdin, stdout, stderr, exit, env } from 'node:process';
import { existsSync } from 'node:fs';

import { detectOs, getDefaultDevName } from './bootstrap/os.mjs';
import { checkPrereqs } from './bootstrap/prereqs.mjs';
import { promptUser, answersFromEnv } from './bootstrap/prompt.mjs';
import { generateEnv } from './bootstrap/env.mjs';
import { startDocker, waitHealthy, dockerLogs } from './bootstrap/docker.mjs';
import { runMigrations, runSeed } from './bootstrap/db.mjs';
import { runInstall } from './bootstrap/install.mjs';
import { printSummary, finalExitCode } from './bootstrap/summary.mjs';
import { HELP_TEXT, printHelp } from './bootstrap/help.mjs';
import { c, log, info, ok, warn, error, step, isTTY } from './bootstrap/ui.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const DEFAULT_PORTS = {
  web: 3650,
  worker: 4400,
  postgres: 5433,
  redis: 6380,
  minioApi: 9200,
  minioConsole: 9201,
  mailpitSmtp: 1026,
  mailpitUi: 8026,
  adminer: 8036,
  langfuse: 3010,
  grafana: 3300,
  nginxHttp: 8080,
  nginxHttps: 8443,
  clamav: 3410,
};

function parseArgs(argv) {
  const out = {
    check: false, yes: false, json: false,
    skipInstall: false, skipDocker: false, skipDb: false,
    resetEnv: false, help: false,
    profiles: new Set(), seed: 'users-roles',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') out.check = true;
    else if (a === '--yes' || a === '-y') out.yes = true;
    else if (a === '--json') out.json = true;
    else if (a === '--skip-install') out.skipInstall = true;
    else if (a === '--skip-docker') out.skipDocker = true;
    else if (a === '--skip-db') out.skipDb = true;
    else if (a === '--reset-env') out.resetEnv = true;
    else if (a === '--profile') {
      const p = argv[++i];
      if (p) out.profiles.add(p);
    }
    else if (a === '--seed') {
      const s = argv[++i];
      if (['users-roles', 'full', 'skip'].includes(s)) out.seed = s;
    }
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

async function runCheckOnly(ctx) {
  const { spinner } = await import('./bootstrap/ui.mjs');
  const spin = spinner('Verificando prerrequisitos...');

  const prereqs = await checkPrereqs({ osInfo: ctx.osInfo, ports: ctx.PORTS });

  spin.stop(true, 'Verificación completada');

  stdout.write('\n');
  stdout.write(`${c.bold}Prerrequisitos del sistema${c.reset}\n`);
  stdout.write(`${'─'.repeat(60)}\n`);

  const checks = [
    ['Node.js', prereqs.node],
    ['pnpm', prereqs.pnpm],
    ['Docker Engine', prereqs.docker],
    ['Docker Compose', prereqs.compose],
    ['OpenSSL', prereqs.openssl],
    ['Memoria RAM', prereqs.memory],
    ['Puertos libres', prereqs.ports],
  ];

  for (const [name, result] of checks) {
    const icon = result.ok ? `${c.green}✓` : `${c.red}✗`;
    stdout.write(`  ${icon} ${name.padEnd(18)} ${c.dim}${result.version || result.totalGb + ' GB' || ''}${c.reset}\n`);
    if (!result.ok && result.fix) {
      stdout.write(`    ${c.yellow}${result.fix}${c.reset}\n`);
    }
  }

  stdout.write('\n');
  if (prereqs.failed) {
    error(`${prereqs.blockers.length} requisito(s) no satisfecho(s).`);
    return 1;
  } else {
    ok('Todos los prerrequisitos satisfechos.');
    if (prereqs.warns.length > 0) {
      stdout.write(`${c.yellow}Advertencias:${c.reset}\n`);
      for (const w of prereqs.warns) stdout.write(`  ${c.yellow}⚠ ${w}${c.reset}\n`);
    }
    return 0;
  }
}

async function main() {
  const args = parseArgs(argv.slice(2));

  if (args.help) {
    printHelp();
    exit(0);
  }

  process.on('SIGINT', () => {
    stderr.write('\n' + c.red + 'Cancelado por el usuario.\n' + c.reset);
    exit(2);
  });

  const osInfo = await detectOs();
  const ctx = {
    osInfo,
    PORTS: DEFAULT_PORTS,
    phases: {
      prereqs: 'pending',
      env: 'pending',
      docker: 'pending',
      migrations: 'pending',
      seed: 'pending',
      install: 'pending',
    },
  };

  if (args.check) {
    ctx.osInfo = osInfo;
    const code = await runCheckOnly(ctx);
    exit(code);
  }

  log(`${c.dim}Gallium Bootstrap — ${osInfo.label}${c.reset}\n`);

  if (!args.yes && stdin.isTTY) {
    ctx.answers = await promptUser({ root: ROOT, argv: args, osInfo });
  } else {
    log(`${c.dim}Modo no-interactivo — usando defaults / variables de entorno${c.reset}`);
    ctx.answers = {
      ...answersFromEnv(),
      devName: env.DEV_NAME || getDefaultDevName(),
      aiKey: env.AI_KEY || '',
      aiModel: env.AI_MODEL || 'gpt-4o-mini',
      aiBaseUrl: env.AI_BASE_URL || '',
      aiEmbeddingModel: env.AI_EMBEDDING_MODEL || 'text-embedding-3-small',
      seedChoice: ['users-roles', 'full', 'skip'].includes(args.seed) ? args.seed : 'users-roles',
      regenerateEnv: args.resetEnv,
      installDeps: !args.skipInstall,
      profiles: {
        clamav: args.profiles.has('clamav'),
        langfuse: args.profiles.has('langfuse'),
        tempo: args.profiles.has('tempo'),
        nginx: args.profiles.has('nginx'),
      },
    };
  }

  const phaseTotal = 5;
  let phaseNum = 1;

  step(phaseNum++, phaseTotal, 'Verificando prerrequisitos');
  const prereqs = await checkPrereqs({ osInfo, ports: ctx.PORTS });
  ctx.phases.prereqs = 'ok';

  if (prereqs.failed) {
    error('Prerrequisitos no satisfechos:');
    for (const b of prereqs.blockers) error(`  ${b}`);
    exit(1);
  }

  if (prereqs.warns.length > 0) {
    for (const w of prereqs.warns) warn(`Advertencia: ${w}`);
  }

  if (!existsSync(join(ROOT, '.env')) || args.resetEnv || ctx.answers.regenerateEnv) {
    step(phaseNum++, phaseTotal, 'Generando .env');
    const envResult = await generateEnv({
      root: ROOT,
      answers: ctx.answers,
      force: args.resetEnv,
    });
    ctx.phases.env = 'ok';
    if (envResult.created) {
      ok('.env generado');
    } else {
      info('.env conservado (ya existe)');
      ctx.phases.env = 'skipped';
    }
  } else {
    info('.env ya existe — saltando generación');
    ctx.phases.env = 'skipped';
    phaseNum++;
  }

  if (!args.skipDocker) {
    step(phaseNum++, phaseTotal, 'Levantando Docker stack');
    await startDocker({ root: ROOT, profiles: ctx.answers.profiles });
    info('Esperando servicios healthy...');

    let health;
    try {
      health = await waitHealthy({
        root: ROOT,
        ports: ctx.PORTS,
        profiles: ctx.answers.profiles,
        onProgress: (svc, attempt) => {
          if (isTTY) process.stdout.write(`\r${c.dim}  ${svc}: intento ${attempt}...${c.reset}`);
        },
      });
    } catch (err) {
      error(`Healthcheck falló: ${err.message}`);
      health = { ok: false };
    }

    if (health.ok) {
      ok('Todos los servicios están healthy');
      ctx.phases.docker = 'ok';
    } else {
      error(`Servicio fallido: ${health.failedAt}`);
      info('Logs del servicio:');
      await dockerLogs(health.failedAt, ROOT, 30);
      ctx.phases.docker = 'failed';
      exit(1);
    }
  } else {
    info('Docker stack saltado (--skip-docker)');
    ctx.phases.docker = 'skipped';
    phaseNum++;
  }

  if (!args.skipDb) {
    step(phaseNum++, phaseTotal, 'Ejecutando migraciones Prisma');
    const mig = await runMigrations({ root: ROOT });
    ctx.phases.migrations = mig.ok ? 'ok' : 'failed';

    if (mig.ok && ctx.answers.seedChoice !== 'skip') {
      step(phaseNum++, phaseTotal, `Ejecutando seed (${ctx.answers.seedChoice})`);
      const seed = await runSeed({ root: ROOT, choice: ctx.answers.seedChoice });
      ctx.phases.seed = seed.ok ? 'ok' : 'failed';
    } else {
      if (ctx.answers.seedChoice === 'skip') {
        info('Seed saltado por elección del usuario');
        ctx.phases.seed = 'skipped';
      }
      phaseNum++;
    }
  } else {
    info('Migraciones y seed saltados (--skip-db)');
    ctx.phases.migrations = 'skipped';
    ctx.phases.seed = 'skipped';
    phaseNum += 2;
  }

  if (ctx.answers.installDeps) {
    step(phaseNum++, phaseTotal, 'Instalando dependencias (pnpm install)');
    const inst = await runInstall({ root: ROOT, skipInstall: args.skipInstall });
    if (inst.skipped) {
      info(`Install saltado: ${inst.reason}`);
      ctx.phases.install = 'skipped';
    } else if (inst.ok) {
      ok(`Dependencias instaladas en ${inst.elapsedMs}ms`);
      ctx.phases.install = 'ok';
    } else {
      error('Install falló');
      ctx.phases.install = 'failed';
    }
  } else {
    info('Install saltado por elección del usuario');
    ctx.phases.install = 'skipped';
  }

  printSummary({ ctx });

  const code = finalExitCode(ctx.phases);
  exit(code);
}

await main();
