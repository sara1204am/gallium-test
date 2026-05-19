#!/usr/bin/env node
// ga10_doctor — repository health scan.
// Runs a battery of static checks and exits 1 on any violation. Cheap (no DB,
// no network), so the CI gate stays fast. Add a new check by dropping a module
// in checks/ that default-exports { id, label, run() → { issues: [...] } }.
//
// Usage:
//   node scripts/ga10-doctor/index.mjs           # run all checks
//   node scripts/ga10-doctor/index.mjs --json    # machine-readable output
//   node scripts/ga10-doctor/index.mjs --only auth,csrf
//   node scripts/ga10-doctor/index.mjs --fix     # autofix where supported

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readdir } from 'node:fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..', '..');

const args = parseArgs(process.argv.slice(2));

async function main() {
  const checks = await loadChecks();
  const selected = args.only ? checks.filter((c) => args.only.includes(c.id)) : checks;
  if (selected.length === 0) {
    console.error('No checks matched --only filter');
    process.exit(2);
  }

  const results = [];
  for (const check of selected) {
    const t0 = Date.now();
    let outcome;
    try {
      outcome = await check.run({ root: ROOT, fix: args.fix });
    } catch (err) {
      outcome = { issues: [{ severity: 'error', message: `check crashed: ${err.message}` }] };
    }
    results.push({
      id: check.id,
      label: check.label,
      durationMs: Date.now() - t0,
      ...outcome,
    });
  }

  if (args.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    printHuman(results);
  }

  // Exit code: 1 on any ERROR-severity issue, 0 otherwise. WARNs are
  // informational so a healthy repo can stay at exit 0 while we triage them.
  const totalErrors = results.reduce(
    (s, r) => s + (r.issues?.filter((i) => i.severity === 'error').length ?? 0),
    0,
  );
  process.exit(totalErrors > 0 ? 1 : 0);
}

async function loadChecks() {
  const dir = join(__dirname, 'checks');
  const entries = await readdir(dir);
  const mods = [];
  for (const f of entries.sort()) {
    if (!f.endsWith('.mjs')) continue;
    const mod = await import(join(dir, f));
    if (!mod.default) {
      console.warn(`check ${f} has no default export — skipping`);
      continue;
    }
    mods.push(mod.default);
  }
  return mods;
}

function parseArgs(argv) {
  const out = { json: false, only: null, fix: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--fix') out.fix = true;
    else if (a === '--only') out.only = (argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  }
  return out;
}

function printHuman(results) {
  const RED = '\x1b[31m';
  const GREEN = '\x1b[32m';
  const YELLOW = '\x1b[33m';
  const DIM = '\x1b[2m';
  const RESET = '\x1b[0m';
  const isTTY = process.stdout.isTTY;
  const c = (color, text) => (isTTY ? `${color}${text}${RESET}` : text);

  console.log('');
  console.log(c(DIM, 'ga10_doctor — repository health scan'));
  console.log('');

  let totalErrors = 0;
  let totalWarns = 0;
  for (const r of results) {
    const errs = (r.issues ?? []).filter((i) => i.severity === 'error').length;
    const warns = (r.issues ?? []).filter((i) => i.severity === 'warn').length;
    totalErrors += errs;
    totalWarns += warns;
    const status = errs === 0 && warns === 0 ? c(GREEN, '✓')
      : errs > 0 ? c(RED, '✗')
      : c(YELLOW, '!');
    console.log(`${status} ${r.label.padEnd(48)} ${c(DIM, `${r.durationMs}ms`)}`);
    for (const issue of r.issues ?? []) {
      const sev = issue.severity === 'error' ? c(RED, 'ERROR')
        : issue.severity === 'warn' ? c(YELLOW, 'WARN ')
        : '     ';
      console.log(`    ${sev} ${issue.message}`);
      if (issue.path) console.log(c(DIM, `        ${issue.path}${issue.line ? ':' + issue.line : ''}`));
    }
  }

  console.log('');
  if (totalErrors === 0 && totalWarns === 0) {
    console.log(c(GREEN, 'All checks passed.'));
  } else if (totalErrors === 0) {
    console.log(c(YELLOW, `0 errors, ${totalWarns} warning${totalWarns === 1 ? '' : 's'} — non-blocking.`));
  } else {
    console.log(c(RED, `${totalErrors} error${totalErrors === 1 ? '' : 's'}, ${totalWarns} warning${totalWarns === 1 ? '' : 's'}.`));
  }
}

await main();
