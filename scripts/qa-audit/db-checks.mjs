#!/usr/bin/env node
// qa-audit: DB-layer static + clean-DB checks.
//
// This is the deterministic DB stage of the /qa-audit-native skill (Stage 1).
// It is intentionally NOT a ga10-doctor check: doctor runs on every push and
// must stay cheap/quiet, whereas these are heavier audit checks (some shell out
// to Prisma and one needs a reachable ephemeral DB). Keep them here. Safe to run
// on demand, on any branch — not tied to a release.
//
// Checks:
//   1. prisma validate           — schema is internally valid          (error)
//   2. schema <-> migration drift — schema edited but no migration      (error)
//      via `prisma migrate diff --from-migrations --to-schema-datamodel`
//   3. destructive migrations     — DROP TABLE/COLUMN, etc. for review  (warn)
//
// Usage:
//   node scripts/qa-audit/db-checks.mjs           # human output
//   node scripts/qa-audit/db-checks.mjs --json    # machine-readable
//
// Exit code: 1 on any error-severity finding, 0 otherwise (warns are non-fatal).
//
// NOTE: the drift check uses DATABASE_URL as the Prisma shadow DB and will RESET
// it — only ever point this at a local/ephemeral DB. The skill runs this BEFORE
// `db:reset`, so the wipe is expected and immediately followed by a fresh reset.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { walk, readUtf8, rel, findLines } from '../ga10-doctor/util.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const WEB = join(ROOT, 'apps', 'web');
const MIGRATIONS_DIR = join(WEB, 'prisma', 'migrations');

const args = process.argv.slice(2);
const asJson = args.includes('--json');

// Run a Prisma CLI command inside @ga10/web with the root .env loaded, exactly
// how the package's own db:* scripts do it (`dotenv -e ../../.env -- prisma …`).
function prisma(prismaArgs) {
  return spawnSync(
    'pnpm',
    ['--filter', '@ga10/web', 'exec', 'dotenv', '-e', '../../.env', '--', 'prisma', ...prismaArgs],
    { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' },
  );
}

const checks = [];

// ── 1. prisma validate ─────────────────────────────────────────────────────
{
  const r = prisma(['validate']);
  if (r.error) {
    checks.push({ id: 'validate', issues: [{ severity: 'error', message: `could not run prisma validate: ${r.error.message}` }] });
  } else if (r.status !== 0) {
    checks.push({ id: 'validate', issues: [{ severity: 'error', message: `prisma validate failed`, detail: (r.stderr || r.stdout || '').trim().split('\n').slice(-12).join('\n') }] });
  } else {
    checks.push({ id: 'validate', issues: [] });
  }
}

// ── 2. schema <-> migration drift ──────────────────────────────────────────
// `migrate diff --exit-code` returns 2 when the migrations folder does not
// produce the current schema (i.e. someone edited schema.prisma without adding
// a migration). 0 = in sync. Anything else = the check itself could not run
// (e.g. no DB), which we surface as a non-fatal warn rather than a false P0.
{
  const r = prisma([
    'migrate', 'diff',
    '--from-migrations', 'prisma/migrations',
    '--to-schema-datamodel', 'prisma/schema.prisma',
    '--shadow-database-url', process.env.SHADOW_DATABASE_URL || process.env.DATABASE_URL || '',
    '--exit-code',
  ]);
  if (r.error) {
    checks.push({ id: 'drift', issues: [{ severity: 'warn', message: `drift not checked (prisma migrate diff could not run): ${r.error.message}` }] });
  } else if (r.status === 0) {
    checks.push({ id: 'drift', issues: [] });
  } else if (r.status === 2) {
    checks.push({ id: 'drift', issues: [{ severity: 'error', message: 'schema.prisma has changes not captured in a migration — run `pnpm db:migrate`', detail: (r.stdout || '').trim().split('\n').slice(0, 40).join('\n') }] });
  } else {
    checks.push({ id: 'drift', issues: [{ severity: 'warn', message: `drift not checked (needs a reachable shadow DB; set SHADOW_DATABASE_URL or DATABASE_URL to a local/ephemeral DB)`, detail: (r.stderr || '').trim().split('\n').slice(-8).join('\n') }] });
  }
}

// ── 3. destructive migrations (static scan, scoped to the branch delta) ─────
// Surface DATA-LOSING DDL so a reviewer eyeballs it. We deliberately exclude
// `DROP CONSTRAINT` (Prisma drops+re-adds FKs whenever an onDelete changes —
// benign churn that would otherwise bury the signal) and SQL comment lines.
// Non-fatal: drops are sometimes intentional, never a surprise.
//
// Scope: only migrations ADDED on this branch vs the base (default `master`, or
// QA_BASE) — the delta under review. If git is unavailable we fall back to
// scanning everything and say so, so the noise is never silent.
const DATA_LOSING = /\b(DROP\s+TABLE|DROP\s+COLUMN|DROP\s+SCHEMA|TRUNCATE)\b/i;
const baseRef = process.env.QA_BASE || 'master';
{
  const issues = [];
  let scope = 'branch delta';
  let migrationFiles = null;

  const git = spawnSync('git', ['diff', '--name-only', '--diff-filter=A', `${baseRef}...HEAD`, '--', 'apps/web/prisma/migrations'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
  if (git.status === 0) {
    migrationFiles = git.stdout.split('\n').map((l) => l.trim()).filter((l) => l.endsWith('migration.sql')).map((l) => join(ROOT, l));
    if (migrationFiles.length === 0) {
      issues.push({ severity: 'warn', message: `no new migrations vs ${baseRef} — nothing to scan` });
    }
  } else {
    scope = `full history (git diff vs ${baseRef} unavailable)`;
    issues.push({ severity: 'warn', message: `could not diff against ${baseRef}; scanning all migrations instead` });
  }

  const targets = [];
  if (migrationFiles && migrationFiles.length) {
    targets.push(...migrationFiles);
  } else if (!migrationFiles) {
    for await (const path of walk(MIGRATIONS_DIR, (p) => p.endsWith('migration.sql'))) targets.push(path);
  }

  for (const path of targets) {
    let text;
    try { text = await readUtf8(path); } catch { continue; }
    const lines = text.split('\n');
    for (const line of findLines(text, DATA_LOSING)) {
      const content = lines[line - 1].trim();
      if (content.startsWith('--')) continue; // SQL comment
      issues.push({
        severity: 'warn',
        message: `data-losing DDL — confirm intentional: ${content.slice(0, 100)}`,
        path: rel(ROOT, path),
        line,
      });
    }
  }
  checks.push({ id: 'destructive-migrations', scope, issues });
}

// ── output ──────────────────────────────────────────────────────────────────
const allIssues = checks.flatMap((c) => c.issues.map((i) => ({ check: c.id, ...i })));
const errors = allIssues.filter((i) => i.severity === 'error');
const warns = allIssues.filter((i) => i.severity === 'warn');

if (asJson) {
  console.log(JSON.stringify({ checks, summary: { errors: errors.length, warns: warns.length } }, null, 2));
} else {
  const C = process.stdout.isTTY;
  const red = (s) => (C ? `\x1b[31m${s}\x1b[0m` : s);
  const yellow = (s) => (C ? `\x1b[33m${s}\x1b[0m` : s);
  const green = (s) => (C ? `\x1b[32m${s}\x1b[0m` : s);
  const dim = (s) => (C ? `\x1b[2m${s}\x1b[0m` : s);
  console.log('');
  console.log(dim('qa-audit — DB layer (static + clean DB)'));
  console.log('');
  for (const c of checks) {
    const e = c.issues.filter((i) => i.severity === 'error').length;
    const w = c.issues.filter((i) => i.severity === 'warn').length;
    const mark = e ? red('✗') : w ? yellow('!') : green('✓');
    console.log(`${mark} ${c.id}`);
    for (const i of c.issues) {
      const sev = i.severity === 'error' ? red('ERROR') : yellow('WARN ');
      console.log(`    ${sev} ${i.message}`);
      if (i.path) console.log(dim(`        ${i.path}${i.line ? ':' + i.line : ''}`));
      if (i.detail) console.log(dim(i.detail.split('\n').map((l) => '        ' + l).join('\n')));
    }
  }
  console.log('');
  console.log(errors.length === 0 ? green(`DB layer OK (${warns.length} warning${warns.length === 1 ? '' : 's'}).`) : red(`${errors.length} error${errors.length === 1 ? '' : 's'}, ${warns.length} warning${warns.length === 1 ? '' : 's'}.`));
}

process.exit(errors.length > 0 ? 1 : 0);
