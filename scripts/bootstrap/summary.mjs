import { stdout } from 'node:process';
import { c, table, banner } from './ui.mjs';

const SEED_USERS = [
  { email: 'super_admin@gallium.local', role: 'super_admin', password: 'sample' },
  { email: 'admin@gallium.local', role: 'admin', password: 'sample' },
  { email: 'editor@gallium.local', role: 'editor', password: 'sample' },
  { email: 'viewer@gallium.local', role: 'viewer', password: 'sample' },
  { email: 'beneficiary@gallium.local', role: 'beneficiary', password: 'sample' },
];

function printSummary({ ctx }) {
  const { phases, PORTS, answers } = ctx;

  stdout.write('\n');
  banner('Gallium Bootstrap — Resumen');

  stdout.write(`\n${c.bold}Servicios disponibles${c.reset}\n`);
  const activeProfiles = Object.entries(answers.profiles).filter(([, v]) => v).map(([k]) => k);

  const rows = [
    ['Next.js (web)', `http://localhost:${PORTS.web}`],
    ['Worker (WebSocket)', `ws://localhost:${PORTS.worker}/ws`],
    ['Postgres', `postgresql://ga10:ga10dev@localhost:${PORTS.postgres}/ga10`],
    ['Redis', `redis://localhost:${PORTS.redis}`],
    ['MinIO API', `http://localhost:${PORTS.minioApi}`],
    ['MinIO Console', `http://localhost:${PORTS.minioConsole} (ga10 / ga10devsecret)`],
    ['Mailpit UI', `http://localhost:${PORTS.mailpitUi}`],
    ['Adminer', `http://localhost:${PORTS.adminer}`],
  ];

  if (activeProfiles.includes('langfuse')) {
    rows.push(['Langfuse UI', `http://localhost:${PORTS.langfuse}`]);
  }
  if (activeProfiles.includes('tempo')) {
    rows.push(['Grafana', `http://localhost:${PORTS.grafana}`]);
    rows.push(['Tempo (OTLP HTTP)', `http://localhost:4318`]);
  }
  if (activeProfiles.includes('clamav')) {
    rows.push(['ClamAV', `localhost:${PORTS.clamav}`]);
  }
  if (activeProfiles.includes('nginx')) {
    rows.push(['Nginx HTTP', `http://localhost:${PORTS.nginxHttp}`]);
    rows.push(['Nginx HTTPS', `https://localhost:${PORTS.nginxHttps} (self-signed)`]);
  }

  table(rows);

  stdout.write(`\n${c.bold}Fases ejecutadas${c.reset}\n`);
  const phaseRows = [];
  for (const [name, status] of Object.entries(phases)) {
    const icon = status === 'ok' ? `${c.green}✓` : status === 'skipped' ? `${c.yellow}⊘` : `${c.red}✗`;
    const label = status === 'pending' ? `${c.dim}...` : status;
    phaseRows.push([name, `${icon} ${label}`]);
  }
  table(phaseRows);

  if (answers.seedChoice !== 'skip') {
    stdout.write(`\n${c.bold}Login rápido (usuarios sembrados)${c.reset}\n`);
    for (const u of SEED_USERS) {
      stdout.write(`  ${c.cyan}${u.email.padEnd(30)}${c.reset} / ${u.password}  (${u.role})\n`);
    }
  }

  stdout.write(`\n${c.green}${c.bold}▶${c.reset} Listo. Para iniciar el desarrollo:\n`);
  stdout.write(`  ${c.bold}pnpm dev${c.reset}\n\n`);
  stdout.write(`${c.dim}Para detener la stack: docker compose -f docker-compose.yml down${c.reset}\n`);
  stdout.write(`${c.dim}Para ver logs: docker compose -f docker-compose.yml logs -f${c.reset}\n`);
}

function finalExitCode(phases) {
  if (phases.docker === 'failed' || phases.install === 'failed') return 1;
  if (phases.migrations === 'failed' || phases.seed === 'failed') return 3;
  return 0;
}

export { printSummary, finalExitCode };
