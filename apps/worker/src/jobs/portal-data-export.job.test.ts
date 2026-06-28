// Tests for the portal-data-export worker job (Phase 7 placeholder).
//
// BullMQ Worker, Redis, Prisma, and the logger are mocked. We capture the Worker
// handler (mocked bullmq) and invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const notifCreate = vi.fn();
vi.mock('../prisma', () => ({
  prisma: { portal_notification: { create: (...a: unknown[]) => notifCreate(...a) } },
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

async function getHandler(): Promise<WorkerHandler> {
  await import('./portal-data-export.job');
  const w = workers.find((x) => x.queueName === 'portal-data-export');
  if (!w) throw new Error('portal-data-export worker not registered');
  return w.handler;
}

describe('portal-data-export worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifCreate.mockResolvedValue({});
  });

  it('creates a data_export_ready notification for the beneficiary', async () => {
    const handler = await getHandler();
    await handler({ id: 'job-1', data: { beneficiaryId: 'ben-1' } });

    expect(notifCreate).toHaveBeenCalledOnce();
    expect(notifCreate.mock.calls[0]![0].data).toMatchObject({
      beneficiaryId: 'ben-1',
      type: 'data_export_ready',
    });
  });

  it('rethrows when the notification create fails', async () => {
    notifCreate.mockRejectedValue(new Error('db down'));
    const handler = await getHandler();
    await expect(handler({ id: 'job-1', data: { beneficiaryId: 'ben-1' } })).rejects.toThrow('db down');
  });
});
