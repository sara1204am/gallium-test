#!/usr/bin/env tsx
// CLI entrypoint for Forge — `pnpm forge run <input>`.
//
// Reads a brief from a file (markdown / plain text) and feeds it through the
// 4-stage pipeline. The orchestrator emits stage events; we render them to
// stdout as a simple timeline. On completion, the Stage 4 PR mode (gh vs
// manifest) is printed so the operator knows where to look.
//
// This is invoked by Abel (and, post-team-growth, by any user with the
// `forge:operator` Casbin role per SLA Rule 4). It never auto-merges.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildContext } from '../src/server/http/context';
import { runForge } from '../src/server/services/forge/orchestrator';
import { uuidv7 } from '../src/lib/sync/uuidv7';

async function main() {
  const args = process.argv.slice(2);
  if (args[0] !== 'run' || !args[1]) {
    console.error('usage: pnpm forge run <brief-file> [--dry-run] [--apply]');
    process.exit(2);
  }
  const file = path.resolve(args[1]);
  const briefText = await readFile(file, 'utf-8');
  const dryRun = args.includes('--dry-run');
  const apply = args.includes('--apply');

  if (apply) process.env.FORGE_APPLY = 'true';

  const runId = uuidv7();
  const ctx = buildContext({});
  ctx.user = {
    id: 'cli',
    email: 'cli@local',
    roles: ['superadmin'], // CLI runs as superadmin per Rule 4
    officeIds: ['*'],
  };

  console.log(`forge: runId=${runId} brief=${path.basename(file)} mode=${dryRun ? 'dry-run' : apply ? 'apply' : 'default'}`);

  const outcome = await runForge(
    ctx,
    { briefText, runId, authorId: 'cli' },
    {
      emitter: (event) => {
        const ts = new Date(event.ts).toISOString().slice(11, 19);
        console.log(`[${ts}] ${event.stage}.${event.status}: ${event.message ?? ''}`);
      },
      skipPr: dryRun,
      // Force manifest mode in CLI unless gh is wired by the environment.
      prMode: dryRun ? 'manifest' : undefined,
    },
  );

  if (outcome.errors.length > 0) {
    console.error('errors:');
    for (const e of outcome.errors) console.error(`  - ${e}`);
  }
  if (outcome.pr) {
    console.log(`\nPR: ${outcome.pr.url ?? '(manifest mode — see .forge-pr-manifest.json)'}`);
    console.log(`Branch: ${outcome.pr.branch}`);
  }
  process.exit(outcome.errors.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
