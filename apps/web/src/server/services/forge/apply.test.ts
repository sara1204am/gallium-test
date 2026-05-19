// Forge Stage 3 — apply tests.
//
// Key behaviours under test:
//   - When FORGE_APPLY != 'true': skipped, no FS writes, no child processes.
//   - When FORGE_APPLY == 'true' + tmp dir: files land at the right paths.
//   - The runner injection lets us simulate prisma+tsc pass / fail without
//     spawning real processes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { apply } from './apply';
import type { GeneratedFile } from './types';

const files: GeneratedFile[] = [
  { path: 'apps/web/_schema/volunteer.ts', content: '// generated\n', kind: 'schema' },
  { path: 'apps/web/prisma/migrations/2026_forge_volunteer/migration.sql', content: '-- sql\n', kind: 'migration' },
];

const savedEnv = { ...process.env };
let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(path.join(tmpdir(), 'forge-apply-'));
  process.env.FORGE_REPO_ROOT = tmp;
});

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
  process.env = { ...savedEnv };
});

describe('apply', () => {
  it('skips everything when FORGE_APPLY != "true"', async () => {
    delete process.env.FORGE_APPLY;
    const result = await apply(files);
    expect(result.skipped).toBe(true);
    expect(result.writtenPaths).toEqual([]);
    // File should NOT exist on disk.
    expect(() => statSync(path.join(tmp, files[0]!.path))).toThrow();
  });

  it('writes files when FORGE_APPLY=true and the runner says pass', async () => {
    process.env.FORGE_APPLY = 'true';
    const runner = vi.fn().mockResolvedValue({ ok: true, stderr: '' });
    const result = await apply(files, { runner });
    expect(result.skipped).toBe(false);
    expect(result.writtenPaths).toContain('apps/web/_schema/volunteer.ts');
    expect(readFileSync(path.join(tmp, files[0]!.path), 'utf-8')).toBe('// generated\n');
    expect(result.typecheckPassed).toBe(true);
    expect(result.prismaValidatePassed).toBe(true);
    expect(result.errorOutput).toBeNull();
    // Runner called twice: once for prisma validate, once for tsc.
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it('reports the failing stderr when validate or typecheck fails', async () => {
    process.env.FORGE_APPLY = 'true';
    const runner = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, stderr: '' })       // prisma ok
      .mockResolvedValueOnce({ ok: false, stderr: 'TS2304: name not found' }); // tsc fail
    const result = await apply(files, { runner });
    expect(result.typecheckPassed).toBe(false);
    expect(result.prismaValidatePassed).toBe(true);
    expect(result.errorOutput).toContain('TS2304');
  });

  it('does not run validation when validationOnly=false', async () => {
    process.env.FORGE_APPLY = 'true';
    const runner = vi.fn().mockResolvedValue({ ok: true, stderr: '' });
    await apply(files, { runner, validationOnly: false });
    expect(runner).not.toHaveBeenCalled();
  });
});
