// Tests for the form-engine-export worker (CSV/XLSX export to MinIO).
//
// BullMQ Worker, Redis, prisma, the ws hub, env, the S3 client, and the CJS
// `exceljs` parser are all mocked. We capture the Worker handler and invoke it
// directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

vi.mock('../env', () => ({
  env: {
    MINIO_ENDPOINT: 'http://minio:9000',
    MINIO_REGION: 'us-east-1',
    MINIO_ACCESS_KEY: 'a',
    MINIO_SECRET_KEY: 's',
    MINIO_BUCKET: 'bucket',
  },
}));

const exportUpdate = vi.fn();
const pivotFindUnique = vi.fn();
const responseFindMany = vi.fn();
const fieldValueFindMany = vi.fn();
const queryRawUnsafe = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    form_export_job: { update: exportUpdate },
    form_pivot_meta: { findUnique: pivotFindUnique },
    form_response: { findMany: responseFindMany },
    form_field_value: { findMany: fieldValueFindMany },
    $queryRawUnsafe: queryRawUnsafe,
  },
}));

const s3Send = vi.fn();
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(() => ({ send: s3Send })),
  PutObjectCommand: vi.fn((input: unknown) => ({ input })),
}));

// NOTE: exceljs is loaded via createRequire (CJS) in generateXLSX, so a vitest
// `vi.mock('exceljs')` does NOT intercept it — the real (installed) exceljs runs
// for the XLSX path. We assert on the S3 upload + DB write instead of internals.

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
  Queue: vi.fn(() => ({ add: vi.fn() })),
}));

const fakeJob = (data: Record<string, unknown>) => ({
  id: 'job-1',
  data: { jobId: 'ej-1', formDefinitionId: 'fd-1', formSlug: 'intake', userId: 'u-1', ...data },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./form-engine-export.job');
  const w = workers.find((x) => x.queueName === 'form-engine-export');
  if (!w) throw new Error('form-engine-export worker not registered');
  return w.handler;
}

describe('form-engine-export worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exportUpdate.mockResolvedValue({});
    s3Send.mockResolvedValue({});
  });

  it('exports CSV via the EAV path, uploads to S3, marks done, emits job:done', async () => {
    pivotFindUnique.mockResolvedValue(null); // → EAV path
    responseFindMany.mockResolvedValue([
      { id: 'r-1', submittedAt: new Date('2026-01-01T00:00:00Z'), userId: 'u-9', status: 'submitted' },
    ]);
    fieldValueFindMany.mockResolvedValue([{ responseId: 'r-1', fieldKey: 'name', valueText: 'Ada' }]);

    const handler = await getHandler();
    await handler(fakeJob({ format: 'csv' }));

    expect(s3Send).toHaveBeenCalledOnce();
    const doneUpdate = exportUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; rowCount: number; storageKey: string } };
    expect(doneUpdate.data.status).toBe('done');
    expect(doneUpdate.data.rowCount).toBe(1);
    expect(doneUpdate.data.storageKey).toBe('form-exports/ej-1.csv');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:u-1',
      'job:done',
      expect.objectContaining({
        queue: 'form-engine-export',
        result: expect.objectContaining({ storageKey: 'form-exports/ej-1.csv', rowCount: 1 }),
      }),
    );
  });

  it('exports XLSX via the pivot-view path when pivot meta is ok', async () => {
    pivotFindUnique.mockResolvedValue({ viewName: 'pivot_intake', refreshStatus: 'ok' });
    queryRawUnsafe.mockResolvedValue([{ response_id: 'r-1', submitted_at: new Date('2026-01-01T00:00:00Z'), name: 'Ada' }]);

    const handler = await getHandler();
    await handler(fakeJob({ format: 'xlsx' }));

    expect(queryRawUnsafe).toHaveBeenCalled();
    expect(s3Send).toHaveBeenCalledOnce();
    const doneUpdate = exportUpdate.mock.calls.at(-1)?.[0] as { data: { storageKey: string } };
    expect(doneUpdate.data.storageKey).toBe('form-exports/ej-1.xlsx');
  });

  it('marks the job failed, emits job:failed and rethrows on error', async () => {
    pivotFindUnique.mockResolvedValue(null);
    responseFindMany.mockRejectedValue(new Error('query boom'));

    const handler = await getHandler();
    await expect(handler(fakeJob({ format: 'csv' }))).rejects.toThrow('query boom');

    const failUpdate = exportUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; errorMessage: string } };
    expect(failUpdate.data.status).toBe('failed');
    expect(failUpdate.data.errorMessage).toBe('query boom');
    expect(hubEmit).toHaveBeenCalledWith('user:u-1', 'job:failed', expect.objectContaining({ error: 'query boom' }));
  });
});
