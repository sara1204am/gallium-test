import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';

// ─── Module-boundary mocks ────────────────────────────────────────────────────

// Force dev gate ON. The service reads env.NODE_ENV; vitest runs under 'test'.
vi.mock('../env', () => ({ env: { NODE_ENV: 'development' } }));

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

const complete = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ complete }) }));

// node:fs is only hit on the non-dry-run apply/undo paths.
vi.mock('node:fs', () => ({
  promises: {
    readFile: vi.fn().mockResolvedValue(''),
    writeFile: vi.fn().mockResolvedValue(undefined),
    mkdir: vi.fn().mockResolvedValue(undefined),
    rm: vi.fn().mockResolvedValue(undefined),
  },
}));

import { promises as fs } from 'node:fs';
import {
  listDrafts,
  getDraft,
  createDraft,
  applyDraft,
  undoDraft,
  suggestSeedRows,
} from './schema-studio.service';
import { ForbiddenError, NotFoundError, BadRequestError, ConflictError } from '../http/errors';
import type { RequestContext } from '../http/context';

const ROLES = ['admin'];

function makeCtx() {
  return {
    requestId: 'test-req',
    ip: '127.0.0.1',
    prisma: {
      form_schema_draft: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    },
    prismaReplica: null,
    redis: {},
    qc: {},
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    user: { id: 'u1', email: 'e@e.com', roles: ROLES, officeIds: [] },
  } as unknown as RequestContext;
}

let ctx = makeCtx();

// A minimal valid additive diff (non-destructive).
const additiveDiff = {
  ops: [
    {
      kind: 'addModel',
      name: 'widget',
      fields: [{ name: 'label', type: 'String' }],
    },
  ],
};

// A destructive diff (dropModel).
const destructiveDiff = {
  ops: [{ kind: 'dropModel', name: 'widget' }],
};

beforeEach(() => {
  ctx = makeCtx();
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  complete.mockReset();
  vi.mocked(fs.readFile).mockReset().mockResolvedValue('');
  vi.mocked(fs.writeFile).mockReset().mockResolvedValue(undefined);
  vi.mocked(fs.mkdir).mockReset().mockResolvedValue(undefined as never);
  vi.mocked(fs.rm).mockReset().mockResolvedValue(undefined);
});

describe('schema-studio — dev gate', () => {
  it('every entry point is blocked when NODE_ENV is not development', async () => {
    vi.resetModules();
    vi.doMock('../env', () => ({ env: { NODE_ENV: 'production' } }));
    const svc = await import('./schema-studio.service');
    // Note: after vi.resetModules() the re-imported module has its own
    // ForbiddenError class identity, so we assert on the code only.
    await expect(svc.listDrafts(ctx, ROLES)).rejects.toMatchObject({
      code: 'schema_studio_dev_only',
    });
    vi.doMock('../env', () => ({ env: { NODE_ENV: 'development' } }));
    vi.resetModules();
  });
});

describe('schema-studio — listDrafts / getDraft', () => {
  it('listDrafts denies when admin read is forbidden', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listDrafts(ctx, ROLES)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listDrafts returns the rows when permitted', async () => {
    (ctx.prisma.form_schema_draft.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 'd1' }]);
    await expect(listDrafts(ctx, ROLES)).resolves.toEqual([{ id: 'd1' }]);
  });

  it('getDraft throws NotFoundError when the draft is missing', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(getDraft(ctx, ROLES, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getDraft returns the draft when found', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'd1' });
    await expect(getDraft(ctx, ROLES, 'd1')).resolves.toEqual({ id: 'd1' });
  });
});

describe('schema-studio — createDraft', () => {
  const input = { name: 'add widget', description: 'd', nlPrompt: 'add a widget table' };

  it('throws ForbiddenError when admin write is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createDraft(ctx, ROLES, input)).rejects.toMatchObject({ constructor: ForbiddenError });
  });

  it('throws ai_read_denied when ai:* read is denied', async () => {
    vi.mocked(acl.enforce).mockImplementation((_r, resource) => Promise.resolve(resource !== 'ai:*'));
    await expect(createDraft(ctx, ROLES, input)).rejects.toMatchObject({ code: 'ai_read_denied' });
  });

  it('throws BadRequestError when the AI returns an invalid diff', async () => {
    complete.mockResolvedValue({ text: '{"not":"a diff"}' });
    await expect(createDraft(ctx, ROLES, input)).rejects.toMatchObject({ code: 'ai_invalid_diff' });
  });

  it('creates a draft and flags destructive=false for an additive diff', async () => {
    complete.mockResolvedValue({ text: '```json\n' + JSON.stringify(additiveDiff) + '\n```' });
    (ctx.prisma.form_schema_draft.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'd1', name: 'add widget' });
    const res = await createDraft(ctx, ROLES, input);
    expect(res).toMatchObject({ id: 'd1', destructive: false });
  });

  it('flags destructive=true for a dropModel diff', async () => {
    complete.mockResolvedValue({ text: JSON.stringify(destructiveDiff) });
    (ctx.prisma.form_schema_draft.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'd2' });
    const res = await createDraft(ctx, ROLES, input);
    expect(res.destructive).toBe(true);
  });
});

describe('schema-studio — applyDraft', () => {
  it('throws ForbiddenError when admin write is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: false })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the draft is missing', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: false })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when the draft is not pending', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'applied', diffJson: additiveDiff, name: 'n',
    });
    await expect(applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: false })).rejects.toMatchObject({
      constructor: ConflictError, code: 'already_applied',
    });
  });

  it('throws draft_diff_corrupt when the stored diff is invalid', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'pending', diffJson: { bogus: true }, name: 'n',
    });
    await expect(applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: false })).rejects.toMatchObject({ code: 'draft_diff_corrupt' });
  });

  it('blocks a destructive apply without destructiveOk', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'pending', diffJson: destructiveDiff, name: 'n',
    });
    await expect(applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: false })).rejects.toMatchObject({
      code: 'destructive_change_requires_confirmation',
    });
  });

  it('dryRun returns the preview without writing files', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'pending', diffJson: additiveDiff, name: 'add widget',
    });
    const res = await applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: true });
    expect(res).toMatchObject({ dryRun: true, destructive: false });
    expect(res.migrationSql).toContain('CREATE TABLE');
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it('writes the migration + appends schema and marks the draft applied', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'pending', diffJson: additiveDiff, name: 'add widget',
    });
    (ctx.prisma.form_schema_draft.update as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'd1', status: 'applied' });
    const res = await applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: false });
    expect(fs.mkdir).toHaveBeenCalled();
    expect(fs.writeFile).toHaveBeenCalled(); // migration.sql + schema.prisma
    expect(res).toMatchObject({ dryRun: false, draft: { status: 'applied' } });
  });

  it('marks the draft failed and throws apply_failed on a filesystem error', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'pending', diffJson: additiveDiff, name: 'add widget',
    });
    vi.mocked(fs.mkdir).mockRejectedValue(new Error('disk full'));
    (ctx.prisma.form_schema_draft.update as ReturnType<typeof vi.fn>).mockResolvedValue({});
    await expect(applyDraft(ctx, ROLES, 'd1', { destructiveOk: false, dryRun: false })).rejects.toMatchObject({ code: expect.stringContaining('apply_failed') });
    expect(ctx.prisma.form_schema_draft.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'failed' }) }),
    );
  });
});

describe('schema-studio — undoDraft', () => {
  it('throws NotFoundError when the draft is missing', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(undoDraft(ctx, ROLES, 'd1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when the draft is not applied', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'pending', diffJson: additiveDiff, name: 'n',
    });
    await expect(undoDraft(ctx, ROLES, 'd1')).rejects.toMatchObject({
      constructor: ConflictError, code: 'only_applied_drafts_can_be_undone',
    });
  });

  it('reverts files + emits rollback SQL and marks the draft reverted', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', status: 'applied', diffJson: additiveDiff, name: 'add widget', migrationName: '0001_add_widget',
    });
    (ctx.prisma.form_schema_draft.update as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'd1', status: 'reverted' });
    // schema.prisma contains the marked block so the splice path runs.
    vi.mocked(fs.readFile).mockResolvedValue(
      '// >>> schema-studio:d1 BEGIN — DO NOT EDIT BY HAND\nmodel widget {}\n// <<< schema-studio:d1 END\n',
    );
    const res = await undoDraft(ctx, ROLES, 'd1');
    expect(fs.rm).toHaveBeenCalled();
    expect(res).toMatchObject({ draft: { status: 'reverted' } });
    expect(res.rollbackSql).toEqual(expect.any(String));
  });
});

describe('schema-studio — suggestSeedRows', () => {
  it('throws ai_read_denied when ai:* read is denied', async () => {
    vi.mocked(acl.enforce).mockImplementation((_r, resource) => Promise.resolve(resource !== 'ai:*'));
    await expect(
      suggestSeedRows(ctx, ROLES, 'd1', { modelName: 'widget' }),
    ).rejects.toMatchObject({ code: 'ai_read_denied' });
  });

  it('throws NotFoundError when the draft is missing', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(
      suggestSeedRows(ctx, ROLES, 'd1', { modelName: 'widget' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws model_not_in_diff when the model is not an addModel op', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', diffJson: additiveDiff,
    });
    await expect(
      suggestSeedRows(ctx, ROLES, 'd1', { modelName: 'other' }),
    ).rejects.toMatchObject({ code: 'model_not_in_diff' });
  });

  it('throws ai_invalid_seed when the AI returns an unparseable response', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', diffJson: additiveDiff,
    });
    complete.mockResolvedValue({ text: 'not json' });
    await expect(
      suggestSeedRows(ctx, ROLES, 'd1', { modelName: 'widget' }),
    ).rejects.toMatchObject({ code: 'ai_invalid_seed' });
  });

  it('returns the validated seed rows on success', async () => {
    (ctx.prisma.form_schema_draft.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'd1', diffJson: additiveDiff,
    });
    const seed = { modelName: 'widget', rows: [{ label: 'A' }, { label: 'B' }] };
    complete.mockResolvedValue({ text: JSON.stringify(seed) });
    await expect(
      suggestSeedRows(ctx, ROLES, 'd1', { modelName: 'widget' }),
    ).resolves.toEqual(seed);
  });
});
