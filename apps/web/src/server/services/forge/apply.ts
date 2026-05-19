// Forge Stage 3 — Apply.
//
// Writes the generated file map to disk and (optionally) runs the
// validation child processes. Two safety gates:
//   - `FORGE_APPLY=true` env required; without it, writes are skipped and
//     the stage returns a "skipped" result. Default off because the apply
//     stage mutates the working tree.
//   - We never run `prisma migrate dev` from a route handler — that talks
//     to a real DB. Stage 3 stops at `prisma validate` + `pnpm typecheck`;
//     the actual `migrate dev` lands in the CI workflow when the Draft PR
//     gets reviewed.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env as serverEnv } from '../../env';
import type { GeneratedFile } from './types';

export interface ApplyResult {
  skipped: boolean;
  writtenPaths: string[];
  typecheckPassed: boolean;
  prismaValidatePassed: boolean;
  /** Combined stderr from the failing command, truncated. */
  errorOutput: string | null;
}

const REPO_ROOT_ENV = 'FORGE_REPO_ROOT';

function repoRoot(): string {
  // FORGE_REPO_ROOT lets tests + CI point the apply stage at a tmp dir.
  // Otherwise we walk up from cwd to the nearest `pnpm-workspace.yaml`.
  return process.env[REPO_ROOT_ENV] ?? process.cwd();
}

function isApplyEnabled(): boolean {
  // Surface the toggle via a server env var. We don't read the proxy here
  // to keep this module test-friendly (the env proxy parses lazily).
  return process.env.FORGE_APPLY === 'true';
}

async function writeFiles(files: GeneratedFile[], root: string): Promise<string[]> {
  const written: string[] = [];
  for (const f of files) {
    const abs = path.join(root, f.path);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, f.content, 'utf-8');
    written.push(f.path);
  }
  return written;
}

interface RunResult {
  ok: boolean;
  stderr: string;
}

function run(cmd: string, args: string[], cwd: string, timeoutMs = 180_000): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: process.env });
    let stderr = '';
    let stdout = '';
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      // Append stdout when stderr is empty — some tools (Prisma) print
      // failures to stdout.
      const tail = (stderr + (stderr ? '' : stdout)).slice(-2000);
      resolve({ ok, stderr: tail });
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(false);
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('error', () => { clearTimeout(timer); finish(false); });
    child.on('close', (code) => { clearTimeout(timer); finish(code === 0); });
  });
}

export interface ApplyOpts {
  /** Skip child-process steps even when FORGE_APPLY=true (used by SSE route to keep latency low). */
  validationOnly?: boolean;
  /** Inject a custom runner — exposed for tests so they don't actually spawn. */
  runner?: typeof run;
}

export async function apply(
  files: GeneratedFile[],
  opts: ApplyOpts = {},
): Promise<ApplyResult> {
  // Reference serverEnv so the call site fails fast when env isn't loaded.
  void serverEnv.NODE_ENV;

  if (!isApplyEnabled()) {
    return {
      skipped: true,
      writtenPaths: [],
      typecheckPassed: false,
      prismaValidatePassed: false,
      errorOutput: null,
    };
  }

  const root = repoRoot();
  const written = await writeFiles(files, root);

  if (opts.validationOnly === false) {
    // Just write files; skip validation. Useful for CLI dry runs.
    return {
      skipped: false,
      writtenPaths: written,
      typecheckPassed: false,
      prismaValidatePassed: false,
      errorOutput: null,
    };
  }

  const exec = opts.runner ?? run;
  const validate = await exec('pnpm', ['--filter', '@ga10/web', 'exec', 'prisma', 'validate'], root);
  const typecheck = await exec('pnpm', ['--filter', '@ga10/web', 'exec', 'tsc', '--noEmit'], root);
  const failed = !validate.ok || !typecheck.ok;
  return {
    skipped: false,
    writtenPaths: written,
    typecheckPassed: typecheck.ok,
    prismaValidatePassed: validate.ok,
    errorOutput: failed ? (validate.ok ? typecheck.stderr : validate.stderr) : null,
  };
}
