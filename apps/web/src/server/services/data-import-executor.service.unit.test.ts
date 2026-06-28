// Fast, fully-mocked unit suite for executeBatch (no DB). Complements the
// DATABASE_URL_TEST-gated integration suite in data-import-executor.service.test.ts,
// which is skipped in the fast unit run.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as autodiscovery from './data-import-autodiscovery.service';
import * as mapper from './data-import-mapper.service';
import * as diff from './data-import-diff.service';
import * as registry from './data-import-registry.service';

vi.mock('./data-import-autodiscovery.service', () => ({ discoverEntityFields: vi.fn() }));
vi.mock('./data-import-mapper.service', () => ({ mapRowToEntity: vi.fn() }));
vi.mock('./data-import-diff.service', () => ({ computeRowDiff: vi.fn() }));
vi.mock('./data-import-registry.service', () => ({
  createRecord: vi.fn(),
  findExistingRecord: vi.fn(),
  snapshotVersion: vi.fn(),
  upsertRecord: vi.fn(),
}));
vi.mock('@ga10/shared/schemas/import-registry', () => ({
  IMPORTABLE_MODELS: ['beneficiary', 'user'],
}));

import { executeBatch } from './data-import-executor.service';
import type { RequestContext } from '../http/context';
import { BadRequestError, NotFoundError } from '../http/errors';

type Row = { id: string; rowIndex: number; rawData: unknown };

function makeBatch(rows: Row[], over: Record<string, unknown> = {}) {
  return {
    id: 'batch-1',
    entityType: 'beneficiary',
    mapping: { col: 'firstName' },
    upsertKey: null,
    duplicateStrategy: 'skip',
    rows,
    ...over,
  };
}

function makeCtx(batch: ReturnType<typeof makeBatch> | null) {
  const rowUpdate = vi.fn().mockResolvedValue({});
  const batchUpdate = vi.fn().mockResolvedValue({});
  const versionFindFirst = vi.fn().mockResolvedValue(null);
  return {
    ctx: {
      requestId: 'r1',
      prisma: {
        data_import_batch: {
          findUnique: vi.fn().mockResolvedValue(batch),
          update: batchUpdate,
        },
        data_import_row: { update: rowUpdate },
        entity_version_log: { findFirst: versionFindFirst },
      },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      user: { id: 'u1', email: 'a@b.com', officeIds: ['o1'] },
    } as unknown as RequestContext,
    rowUpdate,
    batchUpdate,
    versionFindFirst,
  };
}

const rows = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: `row-${i}`, rowIndex: i, rawData: { col: `v${i}` } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(autodiscovery.discoverEntityFields).mockReturnValue([]);
  vi.mocked(mapper.mapRowToEntity).mockImplementation((raw) => raw as Record<string, unknown>);
  vi.mocked(diff.computeRowDiff).mockReturnValue({});
  vi.mocked(registry.createRecord).mockResolvedValue({ id: 'created-id' } as never);
  vi.mocked(registry.findExistingRecord).mockResolvedValue(null as never);
  vi.mocked(registry.upsertRecord).mockResolvedValue({ id: 'up' } as never);
  vi.mocked(registry.snapshotVersion).mockResolvedValue(undefined as never);
});

describe('executeBatch — preconditions', () => {
  it('throws NotFoundError when the batch is missing', async () => {
    const { ctx } = makeCtx(null);
    await expect(executeBatch(ctx, 'batch-x', 'u1')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'batch_not_found',
    });
  });

  it('throws BadRequestError for an unsupported entity type', async () => {
    const { ctx } = makeCtx(makeBatch(rows(1), { entityType: 'gadget' }));
    await expect(executeBatch(ctx, 'batch-1', 'u1')).rejects.toMatchObject({
      constructor: BadRequestError,
      code: 'unsupported_entity',
    });
  });
});

describe('executeBatch — create path', () => {
  it('creates new records and reports DONE with the imported count', async () => {
    const { ctx, batchUpdate } = makeCtx(makeBatch(rows(2)));
    const res = await executeBatch(ctx, 'batch-1', 'u1');
    expect(res).toMatchObject({ batchId: 'batch-1', imported: 2, updated: 0, failed: 0, total: 2, status: 'DONE' });
    expect(registry.createRecord).toHaveBeenCalledTimes(2);
    expect(batchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'IMPORTING' }) }),
    );
    expect(batchUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'DONE', importedCount: 2, failedCount: 0 }) }),
    );
  });

  it('reports PARTIAL and marks the failing row when one createRecord rejects', async () => {
    const { ctx, rowUpdate } = makeCtx(makeBatch(rows(2)));
    vi.mocked(registry.createRecord)
      .mockResolvedValueOnce({ id: 'ok' } as never)
      .mockRejectedValueOnce(new Error('db boom'));
    const res = await executeBatch(ctx, 'batch-1', 'u1');
    expect(res).toMatchObject({ imported: 1, failed: 1, status: 'PARTIAL' });
    expect(rowUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED', error: 'db boom' }) }),
    );
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('reports FAILED when every row fails', async () => {
    const { ctx } = makeCtx(makeBatch(rows(2)));
    vi.mocked(registry.createRecord).mockRejectedValue(new Error('all dead'));
    const res = await executeBatch(ctx, 'batch-1', 'u1');
    expect(res.status).toBe('FAILED');
    expect(res.failed).toBe(2);
  });

  it('invokes the onProgress callback with running tallies', async () => {
    const { ctx } = makeCtx(makeBatch(rows(1)));
    const onProgress = vi.fn();
    await executeBatch(ctx, 'batch-1', 'u1', { onProgress });
    expect(onProgress).toHaveBeenCalledWith(expect.objectContaining({ processed: 1, total: 1, imported: 1 }));
  });
});

describe('executeBatch — upsert path', () => {
  it('skips an existing record (UPDATE/DONE) without writing when strategy=skip', async () => {
    const { ctx } = makeCtx(makeBatch(rows(1), { upsertKey: 'email', duplicateStrategy: 'skip' }));
    vi.mocked(mapper.mapRowToEntity).mockReturnValue({ email: 'a@b.com' });
    vi.mocked(registry.findExistingRecord).mockResolvedValue({ id: 'existing-1' } as never);
    const res = await executeBatch(ctx, 'batch-1', 'u1', { upsertKey: 'email', duplicateStrategy: 'skip' });
    expect(res).toMatchObject({ updated: 1, imported: 0, status: 'DONE' });
    expect(registry.upsertRecord).not.toHaveBeenCalled();
    expect(registry.createRecord).not.toHaveBeenCalled();
  });

  it('fails the row on a duplicate when strategy=error', async () => {
    const { ctx } = makeCtx(makeBatch(rows(1)));
    vi.mocked(mapper.mapRowToEntity).mockReturnValue({ email: 'a@b.com' });
    vi.mocked(registry.findExistingRecord).mockResolvedValue({ id: 'existing-1' } as never);
    const res = await executeBatch(ctx, 'batch-1', 'u1', { upsertKey: 'email', duplicateStrategy: 'error' });
    expect(res).toMatchObject({ failed: 1, status: 'FAILED' });
    expect(registry.upsertRecord).not.toHaveBeenCalled();
  });

  it('overwrites an existing record: snapshots the next version then upserts', async () => {
    const { ctx, versionFindFirst } = makeCtx(makeBatch(rows(1)));
    vi.mocked(mapper.mapRowToEntity).mockReturnValue({ email: 'a@b.com' });
    vi.mocked(registry.findExistingRecord).mockResolvedValue({ id: 'existing-1' } as never);
    versionFindFirst.mockResolvedValue({ version: 4 });
    const res = await executeBatch(ctx, 'batch-1', 'u1', { upsertKey: 'email', duplicateStrategy: 'overwrite' });
    expect(res).toMatchObject({ updated: 1, status: 'DONE' });
    expect(registry.snapshotVersion).toHaveBeenCalledWith(
      expect.anything(), 'beneficiary', 'existing-1', 5, expect.anything(), 'batch-1',
    );
    expect(registry.upsertRecord).toHaveBeenCalled();
  });

  it('creates a new record when the upsertKey value has no existing match', async () => {
    const { ctx } = makeCtx(makeBatch(rows(1)));
    vi.mocked(mapper.mapRowToEntity).mockReturnValue({ email: 'fresh@b.com' });
    vi.mocked(registry.findExistingRecord).mockResolvedValue(null as never);
    const res = await executeBatch(ctx, 'batch-1', 'u1', { upsertKey: 'email', duplicateStrategy: 'overwrite' });
    expect(res).toMatchObject({ imported: 1, status: 'DONE' });
    expect(registry.createRecord).toHaveBeenCalled();
  });
});
