#!/usr/bin/env node
// CLI entry for `pnpm docs:generate` and `pnpm docs:check`.
//
//   --check    Don't write; exit 1 if any AUTO block would change OR any
//              validate.mjs check fails. Use in CI / pre-commit.
//   --json     Print the scan payload to stdout (skips write + validate).
//   --quiet    Suppress the human-readable summary on success.
//
// Always runs validate.mjs (link integrity, Prisma drift, dir drift, ADR
// metadata, bounded-context completeness). In generate mode, validate errors
// are listed but do not block the write. In --check mode they fail the run.

import { scan } from './scan.mjs';
import { render } from './render.mjs';
import { validateAll } from './validate.mjs';

const flags = new Set(process.argv.slice(2));
const check = flags.has('--check');
const jsonOnly = flags.has('--json');
const quiet = flags.has('--quiet');

const scanResult = await scan();

if (jsonOnly) {
  process.stdout.write(JSON.stringify(scanResult, null, 2) + '\n');
  process.exit(0);
}

const { changed, writes } = await render({
  scan: scanResult,
  write: !check,
});

const validationErrors = await validateAll(scanResult);

if (check) {
  const driftedFiles = writes.filter((w) => w.before !== w.after).map((w) => w.path);
  let failed = false;
  if (changed) {
    process.stderr.write(
      'docs AUTO blocks are stale. Run `pnpm docs:generate` to refresh.\n' +
      driftedFiles.map((p) => `  - ${p}`).join('\n') + '\n',
    );
    failed = true;
  }
  if (validationErrors.length) {
    process.stderr.write(
      `\ndocs validation found ${validationErrors.length} issue(s):\n` +
      validationErrors.map((e) => `  - ${e}`).join('\n') + '\n',
    );
    failed = true;
  }
  if (failed) process.exit(1);
  if (!quiet) process.stdout.write('docs are up to date.\n');
  process.exit(0);
}

if (!quiet) {
  const written = writes.filter((w) => w.before !== w.after).length;
  process.stdout.write(
    `docs ${written ? 'updated' : 'unchanged'}: ${scanResult.agentsMdFiles.length} AGENTS.md, ` +
    `${scanResult.rules.length} rules, ${scanResult.skills.length} skills, ` +
    `${scanResult.prismaModels.length} prisma models, ${scanResult.adrs.length} ADRs.\n`,
  );
  if (validationErrors.length) {
    process.stderr.write(
      `\nvalidation found ${validationErrors.length} issue(s) (non-blocking in generate mode):\n` +
      validationErrors.map((e) => `  - ${e}`).join('\n') + '\n',
    );
  }
}
