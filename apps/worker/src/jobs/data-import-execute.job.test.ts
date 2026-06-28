// Tests for the data-import-execute worker job (stage 2 of the import pipeline).
//
// BullMQ Worker + Queue, Redis, Prisma, the WS hub, and the logger are mocked.
// `@prisma/client` (the real Prisma.dmmf used for field discovery) and the
// shared import-registry are NOT mocked — field discovery for `beneficiary`
// runs against the generated client. We capture the Worker handler (mocked
// bullmq) and invoke it directly with a fake `job`.
//
// Coverage note: the CHILD-FK-resolution + 100-row batching branches are
// exercised only on the MAIN path here; the hardest multi-level/upsert paths
// are left to integration tests (they need a live datamodel + real rows).
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const queueAdd = vi.fn();

const batchFindUnique = vi.fn();
const batchUpdate = vi.fn();
const rowUpdate = vi.fn();
const versionCreate = vi.fn();
const benCreate = vi.fn();
const benUpdate = vi.fn();
const benFindUnique = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    data_import_batch: { findUnique: (...a: unknown[]) => batchFindUnique(...a), update: (...a: unknown[]) => batchUpdate(...a) },
    data_import_row: { update: (...a: unknown[]) => rowUpdate(...a) },
    entity_version_log: { create: (...a: unknown[]) => versionCreate(...a) },
    beneficiary: {
      create: (...a: unknown[]) => benCreate(...a),
      update: (...a: unknown[]) => benUpdate(...a),
      findUnique: (...a: unknown[]) => benFindUnique(...a),
    },
  },
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
  Queue: vi.fn(() => ({ add: (...a: unknown[]) => queueAdd(...a) })),
  UnrecoverableError: class UnrecoverableError extends Error {},
}));

const fakeJob = () => ({
  id: 'job-1',
  data: { batchId: 'batch-1', userId: 'user-1' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

function singleParentBatch() {
  return {
    id: 'batch-1',
    entityType: 'beneficiary',
    level: 'SINGLE',
    upsertKey: null,
    mapping: { firstName: 'name', email: 'mail' },
    childEntityType: null,
    childFkColumn: null,
    childFkLookup: null,
    parentKeyColumn: null,
    rows: [
      {
        id: 'row-1',
        rowIndex: 0,
        level: 'PARENT',
        parentRowId: null,
        rawData: { name: 'Ann', mail: 'ann@example.com' },
      },
    ],
  };
}

async function getHandler(): Promise<WorkerHandler> {
  await import('./data-import-execute.job');
  const w = workers.find((x) => x.queueName === 'data-import-execute');
  if (!w) throw new Error('data-import-execute worker not registered');
  return w.handler;
}

describe('data-import-execute worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    batchUpdate.mockResolvedValue({});
    rowUpdate.mockResolvedValue({});
    queueAdd.mockResolvedValue({});
    benCreate.mockResolvedValue({ id: 'ben-new' });
  });

  it('creates a parent row, marks the batch DONE, and emits job:done (main path)', async () => {
    batchFindUnique.mockResolvedValue(singleParentBatch());
    const handler = await getHandler();
    await handler(fakeJob());

    // The beneficiary row was created from the mapped fields.
    expect(benCreate).toHaveBeenCalledOnce();
    const created = benCreate.mock.calls[0]![0].data as Record<string, unknown>;
    expect(created.firstName).toBe('Ann');
    expect(created.email).toBe('ann@example.com');

    // Row marked DONE / CREATE with the new entity id.
    expect(rowUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'row-1' },
        data: expect.objectContaining({ status: 'DONE', operation: 'CREATE', entityId: 'ben-new' }),
      }),
    );

    // Final batch update is the DONE status (no failures).
    const finalBatch = batchUpdate.mock.calls.at(-1)![0] as { data: { status: string; importedCount: number } };
    expect(finalBatch.data.status).toBe('DONE');
    expect(finalBatch.data.importedCount).toBe(1);

    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:done',
      expect.objectContaining({ result: expect.objectContaining({ status: 'DONE' }) }),
    );
  });

  it('marks the batch FAILED (status) when the create throws for every row', async () => {
    batchFindUnique.mockResolvedValue(singleParentBatch());
    benCreate.mockRejectedValue(new Error('unique constraint'));
    const handler = await getHandler();
    await handler(fakeJob());

    // Row recorded FAILED with the error message.
    expect(rowUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED', error: 'unique constraint' }) }),
    );
    const finalBatch = batchUpdate.mock.calls.at(-1)![0] as { data: { status: string; failedCount: number } };
    expect(finalBatch.data.status).toBe('FAILED');
    expect(finalBatch.data.failedCount).toBe(1);
  });

  it('throws UnrecoverableError when the batch is not found', async () => {
    batchFindUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow(/batch_not_found/);
    expect(benCreate).not.toHaveBeenCalled();
  });

  it('throws UnrecoverableError for an unsupported entity type', async () => {
    batchFindUnique.mockResolvedValue({ ...singleParentBatch(), entityType: 'not_a_model' });
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow(/unsupported_entity/);
  });
});
