// Tests for the form-engine-pivot-refresh worker (REFRESH MATERIALIZED VIEW).
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const findUnique = vi.fn();
const update = vi.fn();
const executeRawUnsafe = vi.fn();
vi.mock('../prisma', () => ({
  prisma: { form_pivot_meta: { findUnique, update }, $executeRawUnsafe: executeRawUnsafe },
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = () => ({
  id: 'job-1',
  data: { formDefinitionId: 'fd-1', formSlug: 'intake' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./form-engine-pivot-refresh.job');
  const w = workers.find((x) => x.queueName === 'form-engine-pivot-refresh');
  if (!w) throw new Error('form-engine-pivot-refresh worker not registered');
  return w.handler;
}

describe('form-engine-pivot-refresh worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    update.mockResolvedValue({});
    executeRawUnsafe.mockResolvedValue(undefined);
  });

  it('throws when pivot meta is not found', async () => {
    findUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow(/Pivot meta not found/);
    expect(executeRawUnsafe).not.toHaveBeenCalled();
  });

  it('rejects an unsafe view name without touching the DB', async () => {
    findUnique.mockResolvedValue({ id: 'pm-1', viewName: 'evil"; DROP TABLE x;--' });
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow(/Invalid view name/);
    expect(executeRawUnsafe).not.toHaveBeenCalled();
  });

  it('refreshes the view and marks status ok', async () => {
    findUnique.mockResolvedValue({ id: 'pm-1', viewName: 'pivot_intake' });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(executeRawUnsafe).toHaveBeenCalledWith(
      'REFRESH MATERIALIZED VIEW CONCURRENTLY "pivot_intake"',
    );
    const okUpdate = update.mock.calls.at(-1)?.[0] as { data: { refreshStatus: string } };
    expect(okUpdate.data.refreshStatus).toBe('ok');
  });

  it('marks status failed and rethrows when the refresh errors', async () => {
    findUnique.mockResolvedValue({ id: 'pm-1', viewName: 'pivot_intake' });
    executeRawUnsafe.mockRejectedValue(new Error('refresh boom'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('refresh boom');

    const failUpdate = update.mock.calls.at(-1)?.[0] as { data: { refreshStatus: string; refreshError: string } };
    expect(failUpdate.data.refreshStatus).toBe('failed');
    expect(failUpdate.data.refreshError).toBe('refresh boom');
  });
});
