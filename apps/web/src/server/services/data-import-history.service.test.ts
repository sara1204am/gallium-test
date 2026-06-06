import { describe, it, expect, vi } from 'vitest';
import { listBatchesForUser, getBatchDetail, getBatchRows } from './data-import-history.service';
import { NotFoundError } from '../http/errors';

vi.mock('../auth/office-scope', () => ({
  resolveOfficeScope: vi.fn().mockResolvedValue(['o1']),
}));

const fakeBatch = {
  id: 'b1',
  userId: 'u1',
  officeId: 'o1',
  entityType: 'beneficiary',
  fileName: 'test.csv',
  status: 'DONE',
  level: 'SINGLE',
  validationStatus: 'VALIDATED',
  parentEntityType: null,
  childEntityType: null,
  importedCount: 3,
  failedCount: 0,
  totalRows: 3,
  mapping: { firstName: 'first_name' },
  createdAt: new Date('2025-01-01'),
  updatedAt: 1000,
};

const fakeBatchDetail = {
  ...fakeBatch,
  mapping: { firstName: 'first_name' },
  fileKeyParent: null,
  fileKeyChild: null,
  parentKeyColumn: null,
  childFkColumn: null,
  childFkLookup: null,
  upsertKey: null,
  duplicateStrategy: 'skip',
  fileEncoding: 'utf-8',
  validationErrors: null,
  jobId: null,
};

const ctx = {
  prisma: {
    data_import_batch: {
      findMany: vi.fn().mockResolvedValue([fakeBatch]),
      findUnique: vi.fn().mockResolvedValue(fakeBatch),
      count: vi.fn().mockResolvedValue(1),
    },
    data_import_row: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
  },
  logger: { warn: vi.fn() },
  user: { id: 'u1', roles: ['editor'], officeIds: ['o1'] },
} as any;

describe('listBatchesForUser', () => {
  it('returns batches with no filters', async () => {
    const result = await listBatchesForUser(ctx, 'u1', {});
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.id).toBe('b1');
  });

  it('filters by entityType', async () => {
    const result = await listBatchesForUser(ctx, 'u1', { entityType: 'beneficiary' });
    expect(result.rows).toHaveLength(1);
  });
});

describe('getBatchDetail', () => {
  it('returns detail for existing batch', async () => {
    const result = await getBatchDetail(ctx, 'b1', 'u1');
    expect(result.id).toBe('b1');
    expect(result.mapping).toEqual({ firstName: 'first_name' });
  });

  it('throws NotFoundError for non-existing batch', async () => {
    const emptyCtx = {
      ...ctx,
      prisma: { data_import_batch: { findUnique: vi.fn().mockResolvedValue(null) } },
    } as any;
    await expect(getBatchDetail(emptyCtx, 'missing', 'u1')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('getBatchRows', () => {
  it('returns paginated rows', async () => {
    const result = await getBatchRows(ctx, 'b1', {});
    expect(Array.isArray(result.rows)).toBe(true);
    expect(typeof result.total).toBe('number');
  });
});
