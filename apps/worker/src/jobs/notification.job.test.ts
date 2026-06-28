// Tests for the notification worker job.
//
// BullMQ Worker, Redis, the logger, prisma, and the ws hub are mocked so the
// test runs with no external dependencies. We capture the Worker handler
// (mocked bullmq) and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const notifCreate = vi.fn();
vi.mock('../prisma', () => ({ prisma: { notification: { create: notifCreate } } }));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = (data: unknown) => ({ id: 'job-1', data });

async function getHandler(): Promise<WorkerHandler> {
  await import('./notification.job');
  const w = workers.find((x) => x.queueName === 'notification');
  if (!w) throw new Error('notification worker not registered');
  return w.handler;
}

describe('notification worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifCreate.mockResolvedValue({ id: 'n-1', createdAt: new Date() });
  });

  it('creates the row and emits notification:new (info level by default)', async () => {
    const handler = await getHandler();
    await handler(fakeJob({ userId: 'u-1', title: 'Hi', body: 'there' }));

    expect(notifCreate).toHaveBeenCalledWith({
      data: { userId: 'u-1', title: 'Hi', body: 'there', type: 1, link: null },
      select: { id: true, createdAt: true },
    });
    expect(hubEmit).toHaveBeenCalledWith(
      'user:u-1',
      'notification:new',
      expect.objectContaining({ id: 'n-1', title: 'Hi', body: 'there', level: 'info' }),
    );
  });

  it('maps type → level and forwards link + priority', async () => {
    const handler = await getHandler();
    await handler(fakeJob({ userId: 'u-2', title: 'T', body: 'B', type: 4, priority: 9, link: '/x' }));

    expect(notifCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: 4, link: '/x' }) }),
    );
    expect(hubEmit).toHaveBeenCalledWith(
      'user:u-2',
      'notification:new',
      expect.objectContaining({ level: 'error', priority: 9 }),
    );
  });

  it('propagates a prisma failure (so BullMQ retries) and does not emit', async () => {
    notifCreate.mockRejectedValueOnce(new Error('db down'));
    const handler = await getHandler();
    await expect(handler(fakeJob({ userId: 'u-3', title: 'T', body: 'B' }))).rejects.toThrow('db down');
    expect(hubEmit).not.toHaveBeenCalled();
  });
});
