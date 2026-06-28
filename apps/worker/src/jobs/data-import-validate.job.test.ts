// Tests for the data-import-validate worker job (stage 1 of the import pipeline).
//
// BullMQ Worker, Redis, Prisma, the WS hub, the logger, and storage are mocked.
// `@prisma/client` (real Prisma.dmmf, used for field discovery via createRequire),
// the shared import-registry, exceljs, and csv-parse are NOT mocked — the CSV
// parse path runs for real against a Readable. We capture the Worker handler
// (mocked bullmq) and invoke it directly with a fake `job`.
//
// Coverage note: only the CSV path is exercised; the xlsx (exceljs) branch and
// the MULTI/child-file branch are left to integration tests (they need a real
// workbook stream + a paired child file).
import { Readable } from 'node:stream';
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const getFile = vi.fn();
vi.mock('../storage', () => ({ getFile: (...a: unknown[]) => getFile(...a) }));

const batchFindUnique = vi.fn();
const batchUpdate = vi.fn();
const rowUpdate = vi.fn();
const auditCreate = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    data_import_batch: { findUnique: (...a: unknown[]) => batchFindUnique(...a), update: (...a: unknown[]) => batchUpdate(...a) },
    data_import_row: { update: (...a: unknown[]) => rowUpdate(...a) },
    entity_audit_log: { create: (...a: unknown[]) => auditCreate(...a) },
  },
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
  UnrecoverableError: class UnrecoverableError extends Error {},
}));

const fakeJob = () => ({
  id: 'job-1',
  data: { batchId: 'batch-1', userId: 'user-1' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

function csvBatch() {
  return {
    id: 'batch-1',
    entityType: 'beneficiary',
    level: 'SINGLE',
    fileKeyParent: 'imports/batch-1.csv',
    fileKeyChild: null,
    fileName: 'batch-1.csv',
    mapping: { firstName: 'name', failedLoginCount: 'logins' },
    childEntityType: null,
    parentKeyColumn: null,
    rows: [
      { id: 'row-1', rowIndex: 0, level: 'PARENT', parentRowId: null },
      { id: 'row-2', rowIndex: 1, level: 'PARENT', parentRowId: null },
    ],
  };
}

async function getHandler(): Promise<WorkerHandler> {
  await import('./data-import-validate.job');
  const w = workers.find((x) => x.queueName === 'data-import-validate');
  if (!w) throw new Error('data-import-validate worker not registered');
  return w.handler;
}

describe('data-import-validate worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    batchUpdate.mockResolvedValue({});
    rowUpdate.mockResolvedValue({});
    auditCreate.mockResolvedValue({});
  });

  it('validates clean CSV rows → batch VALIDATED, no field errors', async () => {
    // Two valid rows: name present, logins numeric.
    getFile.mockResolvedValue(Readable.from('name,logins\nAnn,2\nBob,0\n'));
    batchFindUnique.mockResolvedValue(csvBatch());
    const handler = await getHandler();
    await handler(fakeJob());

    // Each row updated VALIDATED.
    expect(rowUpdate).toHaveBeenCalledTimes(2);
    for (const call of rowUpdate.mock.calls) {
      expect((call[0] as { data: { status: string } }).data.status).toBe('VALIDATED');
    }
    const finalBatch = batchUpdate.mock.calls.at(-1)![0] as { data: { validationStatus: string } };
    expect(finalBatch.data.validationStatus).toBe('VALIDATED');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:done',
      expect.objectContaining({ result: expect.objectContaining({ validationStatus: 'VALIDATED', errorCount: 0 }) }),
    );
  });

  it('flags a non-numeric value → row INVALID + batch FAILED', async () => {
    getFile.mockResolvedValue(Readable.from('name,logins\nAnn,not-a-number\nBob,1\n'));
    batchFindUnique.mockResolvedValue(csvBatch());
    const handler = await getHandler();
    await handler(fakeJob());

    // First row INVALID, second VALIDATED.
    const statuses = rowUpdate.mock.calls.map((c) => (c[0] as { data: { status: string } }).data.status);
    expect(statuses).toContain('INVALID');
    const finalBatch = batchUpdate.mock.calls.at(-1)![0] as { data: { validationStatus: string } };
    expect(finalBatch.data.validationStatus).toBe('FAILED');
  });

  it('throws UnrecoverableError when the batch is not found', async () => {
    batchFindUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow(/batch_not_found/);
  });

  it('throws UnrecoverableError (file_not_found) when storage returns NoSuchKey', async () => {
    batchFindUnique.mockResolvedValue(csvBatch());
    getFile.mockRejectedValue(Object.assign(new Error('gone'), { name: 'NoSuchKey' }));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow(/file_not_found/);
  });
});
