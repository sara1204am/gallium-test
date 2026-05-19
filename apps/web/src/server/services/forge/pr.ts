// Forge Stage 4 — PR open.
//
// Two modes, picked at runtime based on which tools are available in the
// process's $PATH:
//   - `gh` mode: shells out to `git` + `gh pr create --draft`. Branch name
//     is `forge/<slug>/<runId>`. Per ADR-025 the PR is ALWAYS Draft and
//     never auto-merged.
//   - `manifest` mode: writes a `.forge-pr-manifest.json` to repo root
//     describing what would have been pushed. Used when:
//       * `gh` is missing (most local dev installs)
//       * `FORGE_PR_MODE=manifest` env override
//       * the route handler context disables `gh` for safety
//
// Either way the orchestrator gets a `{ url, branch, mode }` outcome.
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ForgeGenerationOutput } from './types';

export interface PrOutput {
  url: string | null;
  branch: string;
  mode: 'gh' | 'manifest';
  errorOutput: string | null;
}

function repoRoot(): string {
  return process.env.FORGE_REPO_ROOT ?? process.cwd();
}

function hasBinary(name: string): boolean {
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name]);
  return probe.status === 0;
}

function preferredMode(): 'gh' | 'manifest' {
  if (process.env.FORGE_PR_MODE === 'manifest') return 'manifest';
  if (!hasBinary('gh') || !hasBinary('git')) return 'manifest';
  return 'gh';
}

export interface OpenPrOpts {
  runId: string;
  /** Override the mode (tests + CLI dry-run). */
  forceMode?: 'gh' | 'manifest';
}

export async function openPr(
  gen: ForgeGenerationOutput,
  opts: OpenPrOpts,
): Promise<PrOutput> {
  const mode = opts.forceMode ?? preferredMode();
  const branch = `${gen.branch}/${opts.runId}`;

  if (mode === 'manifest') {
    const manifestPath = path.join(repoRoot(), '.forge-pr-manifest.json');
    const manifest = {
      branch,
      files: gen.files.map((f) => f.path),
      prBody: gen.prBody,
      generatedAt: new Date().toISOString(),
    };
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
    return { url: null, branch, mode: 'manifest', errorOutput: null };
  }

  // gh mode — orchestrate git operations + gh pr create.
  const root = repoRoot();
  const steps: Array<[string, string[]]> = [
    ['git', ['checkout', '-b', branch]],
    ['git', ['add', '--all']],
    ['git', ['commit', '-m', `forge: ${gen.branch}`, '--no-verify']],
    ['git', ['push', '-u', 'origin', branch]],
    ['gh', ['pr', 'create', '--draft', '--title', `Forge: ${gen.branch}`, '--body', gen.prBody]],
  ];
  let lastOutput = '';
  for (const [cmd, args] of steps) {
    const res = spawnSync(cmd, args, { cwd: root, encoding: 'utf-8' });
    lastOutput = (res.stderr || res.stdout || '').toString();
    if (res.status !== 0) {
      return {
        url: null,
        branch,
        mode: 'gh',
        errorOutput: `${cmd} ${args.join(' ')}: ${lastOutput.slice(-1500)}`,
      };
    }
  }
  // gh prints the PR URL on the last successful call.
  const url = lastOutput.trim().split('\n').pop() ?? null;
  return { url, branch, mode: 'gh', errorOutput: null };
}
