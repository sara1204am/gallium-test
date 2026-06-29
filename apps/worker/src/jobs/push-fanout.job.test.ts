// Tests for the push-fanout worker job.
//
// BullMQ Worker, Redis, Prisma, the logger, and web-push are mocked so the test
// runs with no external dependencies. We capture the Worker handler (mocked
// bullmq) and invoke it directly with a fake `job`. VAPID env is set so the job
// does not early-return.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const setVapidDetails = vi.fn();
const sendNotification = vi.fn();
vi.mock('web-push', () => ({
  default: { setVapidDetails: (...a: unknown[]) => setVapidDetails(...a), sendNotification: (...a: unknown[]) => sendNotification(...a) },
}));

const alertFind = vi.fn();
const subFindMany = vi.fn();
const subUpdate = vi.fn().mockResolvedValue({});
vi.mock('../prisma', () => ({
  prisma: {
    alert: { findUnique: alertFind },
    push_subscription: { findMany: subFindMany, update: subUpdate },
  },
}));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = (data: Record<string, unknown>) => ({ id: 'job-1', data });

async function getHandler(): Promise<WorkerHandler> {
  await import('./push-fanout.job');
  const w = workers.find((x) => x.queueName === 'push-fanout');
  if (!w) throw new Error('push-fanout worker not registered');
  return w.handler;
}

function sub(id: string) {
  return { id, endpoint: `https://push/${id}`, p256dh: 'p', auth: 'a' };
}

describe('push-fanout worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // `ensureVapid` caches `vapidConfigured` in module scope; reset the module
    // registry each test so the "VAPID not configured" case is not masked.
    vi.resetModules();
    workers.length = 0;
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
    alertFind.mockResolvedValue({ id: 'alert-1', title: 'T', content: 'C' });
    subFindMany.mockResolvedValue([sub('s1')]);
    subUpdate.mockResolvedValue({});
    sendNotification.mockResolvedValue({});
  });

  it('delivers to each subscription and marks success', async () => {
    const handler = await getHandler();
    await handler(fakeJob({ alertId: 'alert-1', audience: ['user-1'] }));

    expect(sendNotification).toHaveBeenCalledOnce();
    const successUpdate = subUpdate.mock.calls.at(-1)![0] as { data: { failureCount: number } };
    expect(successUpdate.data.failureCount).toBe(0);
  });

  it('revokes a subscription that returns 410 Gone', async () => {
    sendNotification.mockRejectedValue({ statusCode: 410 });
    const handler = await getHandler();
    await handler(fakeJob({ alertId: 'alert-1', audience: ['user-1'] }));

    const update = subUpdate.mock.calls.at(-1)![0] as { data: { revokedAt: Date } };
    expect(update.data.revokedAt).toBeInstanceOf(Date);
  });

  it('increments failureCount on a transient (non-410) send error', async () => {
    sendNotification.mockRejectedValue({ statusCode: 500 });
    const handler = await getHandler();
    await handler(fakeJob({ alertId: 'alert-1', audience: ['user-1'] }));

    const update = subUpdate.mock.calls.at(-1)![0] as { data: { failureCount: { increment: number } } };
    expect(update.data.failureCount).toEqual({ increment: 1 });
  });

  it('skips entirely when VAPID is not configured', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    const handler = await getHandler();
    await handler(fakeJob({ alertId: 'alert-1', audience: ['user-1'] }));
    expect(alertFind).not.toHaveBeenCalled();
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('returns early when the alert no longer exists', async () => {
    alertFind.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob({ alertId: 'gone', audience: ['user-1'] }));
    expect(subFindMany).not.toHaveBeenCalled();
  });
});
