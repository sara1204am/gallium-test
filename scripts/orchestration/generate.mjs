#!/usr/bin/env node
// CLI entry for `pnpm orchestration:generate` and `pnpm orchestration:check`.
//
//   --check    Don't write; exit 1 if the on-disk md differs from what would
//              be generated. Use in CI / pre-commit to catch stale configs.
//   --json     Print the merged payload to stdout (skips md write).
//   --quiet    Suppress the human-readable summary on success.

import { render } from './render.mjs';
import { scan } from './scan.mjs';

const argv = new Set(process.argv.slice(2));
const check = argv.has('--check');
const jsonOnly = argv.has('--json');
const quiet = argv.has('--quiet');

const scanResult = await scan();
const { changed, payload } = await render({
  scan: scanResult,
  write: !check && !jsonOnly,
});

if (jsonOnly) {
  process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  process.exit(0);
}

if (check) {
  if (changed) {
    process.stderr.write(
      'orchestration-config.md is stale.\n' +
        'Run `pnpm orchestration:generate` to refresh.\n',
    );
    process.exit(1);
  }
  if (!quiet) process.stdout.write('orchestration-config.md is up to date.\n');
  process.exit(0);
}

if (!quiet) {
  const modCount = payload.modules.length;
  const agentCount = payload.agents.length;
  process.stdout.write(
    `orchestration-config.md ${changed ? 'updated' : 'unchanged'}: ` +
      `${modCount} modules across ${agentCount} agents.\n`,
  );
}
