import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./extract', () => ({ extract: vi.fn() }));
vi.mock('./generate', () => ({ generate: vi.fn() }));
vi.mock('./apply', () => ({ apply: vi.fn() }));
vi.mock('./pr', () => ({ openPr: vi.fn() }));

import { extract } from './extract';
import { generate } from './generate';
import { apply } from './apply';
import { openPr } from './pr';
import { runForge } from './orchestrator';
import type { ForgeStageEvent } from './types';

const ctx = {} as never;
const input = { briefText: 'a brief', runId: 'run-1', authorId: 'admin-1' };

const extraction = { slug: 'thing', title: 'Thing', entityName: 'thing', fields: [{ name: 'x' }], confidence: 0.9 };
const files = [{ path: 'apps/web/_schema/thing.ts', content: '', kind: 'schema' as const }];

function stages(events: ForgeStageEvent[]) {
  return events.map((e) => `${e.stage}:${e.status}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(extract).mockResolvedValue({ extraction, attempts: 1, rawResponses: [] } as never);
  vi.mocked(generate).mockReturnValue({ files, branch: 'thing', prBody: 'body' } as never);
  vi.mocked(apply).mockResolvedValue({ skipped: false, typecheckPassed: true, prismaValidatePassed: true } as never);
  vi.mocked(openPr).mockResolvedValue({ url: 'http://pr/1', branch: 'forge/thing', mode: 'gh' } as never);
});

describe('runForge — happy path', () => {
  it('runs all 4 stages and emits ok for each', async () => {
    const events: ForgeStageEvent[] = [];
    const outcome = await runForge(ctx, input, { emitter: (e) => events.push(e) });
    expect(outcome.extraction).toEqual(extraction);
    expect(outcome.files).toEqual(files);
    expect(outcome.applied).toEqual({ typecheckPassed: true, prismaValidatePassed: true });
    expect(outcome.pr).toEqual({ url: 'http://pr/1', branch: 'forge/thing', mode: 'gh' });
    expect(outcome.errors).toEqual([]);
    expect(stages(events)).toEqual([
      'extract:started', 'extract:ok',
      'generate:started', 'generate:ok',
      'apply:started', 'apply:ok',
      'pr:started', 'pr:ok',
    ]);
    // The PR body is regenerated AFTER apply, so generate is called twice.
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate).toHaveBeenNthCalledWith(2, extraction, { applied: outcome.applied });
  });

  it('works with no emitter (default no-op)', async () => {
    await expect(runForge(ctx, input)).resolves.toMatchObject({ pr: { mode: 'gh' } });
  });
});

describe('runForge — early termination', () => {
  it('stops after extract fails and records the error', async () => {
    vi.mocked(extract).mockRejectedValue(new Error('llm down'));
    const events: ForgeStageEvent[] = [];
    const outcome = await runForge(ctx, input, { emitter: (e) => events.push(e) });
    expect(outcome.extraction).toBeNull();
    expect(outcome.errors).toEqual(['extract: llm down']);
    expect(stages(events)).toEqual(['extract:started', 'extract:failed']);
    expect(generate).not.toHaveBeenCalled();
  });

  it('stops after generate throws', async () => {
    vi.mocked(generate).mockImplementation(() => { throw new Error('gen boom'); });
    const events: ForgeStageEvent[] = [];
    const outcome = await runForge(ctx, input, { emitter: (e) => events.push(e) });
    expect(outcome.errors).toEqual(['generate: gen boom']);
    expect(stages(events)).toEqual(['extract:started', 'extract:ok', 'generate:started', 'generate:failed']);
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('runForge — apply behaviour', () => {
  it('treats a skipped apply as null applied but continues to PR', async () => {
    vi.mocked(apply).mockResolvedValue({ skipped: true, typecheckPassed: false, prismaValidatePassed: false } as never);
    const outcome = await runForge(ctx, input);
    expect(outcome.applied).toBeNull();
    expect(outcome.pr).not.toBeNull();
  });

  it('carries on to PR even when apply throws (Draft PR still opens)', async () => {
    vi.mocked(apply).mockRejectedValue(new Error('typecheck exploded'));
    const events: ForgeStageEvent[] = [];
    const outcome = await runForge(ctx, input, { emitter: (e) => events.push(e) });
    expect(outcome.errors).toContain('apply: typecheck exploded');
    expect(outcome.pr).not.toBeNull();
    expect(stages(events)).toContain('apply:failed');
    expect(stages(events)).toContain('pr:ok');
  });
});

describe('runForge — PR stage', () => {
  it('skips PR entirely when opts.skipPr is set', async () => {
    const events: ForgeStageEvent[] = [];
    const outcome = await runForge(ctx, input, { skipPr: true, emitter: (e) => events.push(e) });
    expect(outcome.pr).toBeNull();
    expect(openPr).not.toHaveBeenCalled();
    expect(events.at(-1)).toMatchObject({ stage: 'pr', status: 'ok', message: expect.stringMatching(/skipped/) });
    // generate only runs once when PR is skipped (no body regeneration).
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('forwards prMode to openPr and records a manifest result', async () => {
    vi.mocked(openPr).mockResolvedValue({ url: null, branch: 'forge/thing', mode: 'manifest' } as never);
    const outcome = await runForge(ctx, input, { prMode: 'manifest' });
    expect(openPr).toHaveBeenCalledWith(expect.anything(), { runId: 'run-1', forceMode: 'manifest' });
    expect(outcome.pr).toEqual({ url: null, branch: 'forge/thing', mode: 'manifest' });
  });

  it('records a pr error without throwing when openPr fails', async () => {
    vi.mocked(openPr).mockRejectedValue(new Error('gh missing'));
    const outcome = await runForge(ctx, input);
    expect(outcome.errors).toContain('pr: gh missing');
    expect(outcome.pr).toBeNull();
  });
});
