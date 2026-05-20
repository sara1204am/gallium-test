// Walk the workspace, classify each candidate module, apply frontmatter
// overrides, and emit the modules[] section of the orchestration config.
//
// Module granularity: we use "module roots" rather than every single file. A
// module root is a directory worth tracking on its own (e.g. one feature
// module under `apps/web/src/server/services/`). The roots we track:
//
//   - apps/web/src/server/services/<group>/    (only directories, not the
//                                                top-level *.service.ts files
//                                                — those collapse into the
//                                                "services-domain" bucket)
//   - apps/web/src/server/repositories/        (whole dir as one module)
//   - apps/web/src/server/auth/
//   - apps/web/src/server/http/
//   - apps/web/src/server/ai/
//   - apps/web/src/components/<group>/
//   - apps/web/src/lib/<group>/
//   - apps/web/src/app/(dashboard)/<group>/
//   - apps/web/src/app/api/<group>/
//   - apps/worker/src/jobs/
//   - apps/worker/src/ws/
//   - apps/worker/src/scheduler/
//   - packages/<pkg>/src/
//
// Each root gets one entry in modules[]. SLOC is summed over the tree. We
// also collect every AGENTS.md in the workspace and pluck its
// `orchestration:` frontmatter (if any) to apply as an override.

import { readdir, stat, readFile } from 'node:fs/promises';
import { join, relative, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, adjustForSloc, applyOverride } from './heuristics.mjs';
import { readFrontmatter } from './frontmatter.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT = join(dirname(__filename), '..', '..');

const SKIP_DIRS = new Set([
  'node_modules', '.next', '.git', 'dist', '.turbo', 'coverage',
  '.biome', '.storybook', '.agents',
]);

const CODE_EXT = /\.(ts|tsx|mjs|cjs|js|jsx)$/;

// Roots to enumerate. Each entry: { path, perChildModule? }
// `perChildModule: true` ⇒ each immediate subdir is its own module.
// `perChildModule: false` ⇒ the whole path is one module.
const ROOTS = [
  { path: 'apps/web/src/server/services',     perChildModule: true,  childKind: 'dir' },
  { path: 'apps/web/src/server/repositories', perChildModule: false },
  { path: 'apps/web/src/server/auth',         perChildModule: false },
  { path: 'apps/web/src/server/http',         perChildModule: false },
  { path: 'apps/web/src/server/ai',           perChildModule: false },
  { path: 'apps/web/src/server/queues',       perChildModule: false },
  { path: 'apps/web/src/server/storage',      perChildModule: false },
  { path: 'apps/web/src/server/scan',         perChildModule: false },
  { path: 'apps/web/src/server/reports',      perChildModule: false },
  { path: 'apps/web/src/components',          perChildModule: true,  childKind: 'dir' },
  { path: 'apps/web/src/lib',                 perChildModule: true,  childKind: 'dir' },
  { path: 'apps/web/src/hooks',               perChildModule: false },
  { path: 'apps/web/src/context',             perChildModule: false },
  { path: 'apps/web/src/i18n',                perChildModule: false },
  { path: 'apps/web/src/app/(dashboard)',     perChildModule: true,  childKind: 'dir' },
  { path: 'apps/web/src/app/(portal)',        perChildModule: false },
  { path: 'apps/web/src/app/api',             perChildModule: true,  childKind: 'dir' },
  { path: 'apps/web/prisma',                  perChildModule: false },
  { path: 'apps/web/messages',                perChildModule: false },
  { path: 'apps/worker/src/jobs',             perChildModule: false },
  { path: 'apps/worker/src/ws',               perChildModule: false },
  { path: 'apps/worker/src/scheduler',        perChildModule: false },
  { path: 'apps/worker/src/ai',               perChildModule: false },
  { path: 'apps/worker/src/reports',          perChildModule: false },
  { path: 'packages/shared/src/schemas',      perChildModule: false },
  { path: 'packages/shared/src/types',        perChildModule: false },
  { path: 'packages/shared/src/dsl',          perChildModule: false },
  { path: 'packages/shared/src/constants',    perChildModule: false },
  { path: 'packages/mcp/src',                 perChildModule: false },
  { path: 'packages/mcp-runtime/src',         perChildModule: false },
];

async function exists(p) {
  try { await stat(p); return true; } catch { return false; }
}

async function* walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch { return; }
  for (const e of entries) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else if (e.isFile()) yield full;
  }
}

async function sumSloc(dir) {
  let sloc = 0;
  let files = 0;
  for await (const f of walk(dir)) {
    if (!CODE_EXT.test(f) && !f.endsWith('.json')) continue;
    let text;
    try { text = await readFile(f, 'utf8'); } catch { continue; }
    sloc += text.split('\n').length;
    files += 1;
  }
  return { sloc, files };
}

async function findAgentsMd(dir) {
  const candidate = join(dir, 'AGENTS.md');
  if (await exists(candidate)) return candidate;
  return null;
}

async function buildModule(absPath, relPath) {
  const { sloc, files } = await sumSloc(absPath);
  const verdict = adjustForSloc(classify(relPath), sloc, {
    exportsCrossModule: true,
  });
  const agentsMd = await findAgentsMd(absPath);
  let override = null;
  if (agentsMd) {
    const fm = await readFrontmatter(agentsMd);
    override = fm?.orchestration ?? null;
  }
  const merged = applyOverride(verdict, override);
  if (merged.skip) return null;

  const id = merged.id || idFromPath(relPath);
  return {
    id,
    path: relPath,
    sloc,
    files,
    tier: merged.tier,
    complexity: merged.complexity,
    fan_out: merged.fan_out,
    agent_id: merged.agent_id,
    rule: merged.rule,
    ...(merged._adjusted ? { sloc_adjusted: merged._adjusted } : {}),
    ...(override ? { override: true } : {}),
    ...(Array.isArray(merged.depends_on) ? { depends_on: merged.depends_on } : {}),
    ...(Array.isArray(merged.owns) ? { owns: merged.owns } : {}),
  };
}

function idFromPath(relPath) {
  return relPath
    .replace(/^apps\/web\/src\//, '')
    .replace(/^apps\/worker\/src\//, 'worker/')
    .replace(/^packages\//, 'pkg/')
    .replace(/[/(){}@]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function scan({ root = ROOT } = {}) {
  const modules = [];
  for (const r of ROOTS) {
    const abs = join(root, r.path);
    if (!(await exists(abs))) continue;

    if (!r.perChildModule) {
      const mod = await buildModule(abs, r.path);
      if (mod) modules.push(mod);
      continue;
    }

    let entries = [];
    try { entries = await readdir(abs, { withFileTypes: true }); } catch {}
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (SKIP_DIRS.has(e.name)) continue;
      const childAbs = join(abs, e.name);
      const childRel = relative(root, childAbs);
      if (r.childKind === 'dir' && !e.isDirectory()) continue;
      const mod = await buildModule(childAbs, childRel);
      if (mod) modules.push(mod);
    }
  }

  // Snapshot counts that previously lived in the hand-written table.
  const snapshot = await computeSnapshot(root, modules);

  // Group modules by agent_id for easy consumption by the renderer.
  const byAgent = {};
  for (const m of modules) {
    if (!byAgent[m.agent_id]) byAgent[m.agent_id] = [];
    byAgent[m.agent_id].push(m.id);
  }

  return { modules, byAgent, snapshot, generated_at: new Date().toISOString().slice(0, 10) };
}

async function computeSnapshot(root, modules) {
  const sloc = { web: 0, worker: 0, packages: 0 };
  let migrations = 0;
  let services = 0;
  let repositories = 0;
  let jobs = 0;
  let apiTrees = 0;
  let pageTrees = 0;
  let componentGroups = 0;

  for await (const f of walk(join(root, 'apps/web/src'))) {
    if (!CODE_EXT.test(f)) continue;
    try { sloc.web += (await readFile(f, 'utf8')).split('\n').length; } catch {}
  }
  for await (const f of walk(join(root, 'apps/worker/src'))) {
    if (!CODE_EXT.test(f)) continue;
    try { sloc.worker += (await readFile(f, 'utf8')).split('\n').length; } catch {}
  }
  for await (const f of walk(join(root, 'packages'))) {
    if (!CODE_EXT.test(f)) continue;
    try { sloc.packages += (await readFile(f, 'utf8')).split('\n').length; } catch {}
  }

  try {
    const migrationDir = join(root, 'apps/web/prisma/migrations');
    const entries = await readdir(migrationDir, { withFileTypes: true });
    migrations = entries.filter((e) => e.isDirectory()).length;
  } catch {}

  try {
    const svc = join(root, 'apps/web/src/server/services');
    services = (await readdir(svc)).filter((n) => n.endsWith('.service.ts')).length;
  } catch {}

  try {
    const repo = join(root, 'apps/web/src/server/repositories');
    repositories = (await readdir(repo)).filter((n) => n.endsWith('.repository.ts')).length;
  } catch {}

  try {
    const jobsDir = join(root, 'apps/worker/src/jobs');
    jobs = (await readdir(jobsDir)).filter((n) => n.endsWith('.job.ts')).length;
  } catch {}

  try {
    const apiDir = join(root, 'apps/web/src/app/api');
    apiTrees = (await readdir(apiDir, { withFileTypes: true })).filter((e) => e.isDirectory()).length;
  } catch {}

  try {
    const dashDir = join(root, 'apps/web/src/app/(dashboard)');
    pageTrees = (await readdir(dashDir, { withFileTypes: true })).filter((e) => e.isDirectory()).length;
  } catch {}

  try {
    const compDir = join(root, 'apps/web/src/components');
    componentGroups = (await readdir(compDir, { withFileTypes: true })).filter((e) => e.isDirectory()).length;
  } catch {}

  let prismaSchemaLines = 0;
  try {
    prismaSchemaLines = (await readFile(join(root, 'apps/web/prisma/schema.prisma'), 'utf8')).split('\n').length;
  } catch {}

  return {
    sloc,
    prisma_schema_lines: prismaSchemaLines,
    prisma_migrations: migrations,
    services,
    repositories,
    jobs,
    api_trees: apiTrees,
    page_trees: pageTrees,
    component_groups: componentGroups,
    modules_total: modules.length,
  };
}

// CLI entry: `node scripts/orchestration/scan.mjs [--json]` prints the scan
// payload. Without --json, prints a human-readable summary.
if (import.meta.url === `file://${process.argv[1]}`) {
  const json = process.argv.includes('--json');
  const result = await scan();
  if (json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    const { modules, snapshot } = result;
    process.stdout.write(`Discovered ${modules.length} modules.\n`);
    for (const m of modules) {
      process.stdout.write(
        `  [${m.tier.padEnd(6)}] ${m.id.padEnd(40)} ${m.path}` +
          (m.override ? '  (override)' : m.sloc_adjusted ? `  (adj: ${m.sloc_adjusted})` : '') +
          '\n',
      );
    }
    process.stdout.write(`\nSnapshot: ${JSON.stringify(snapshot)}\n`);
  }
}
