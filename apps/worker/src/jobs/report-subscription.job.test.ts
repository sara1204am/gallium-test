// Tests for the report-subscription worker job.
//
// BullMQ (Worker/Queue/QueueEvents), Redis, Prisma, nodemailer, the webhook
// delivery helper, the cron-next calculator, and the hub are all mocked so the
// test runs with no external dependencies. We capture the Worker handler (mocked
// bullmq) and invoke it directly with a fake `job`, and stub global `fetch` for
// the internal report-data resolve call.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {}, bullmqConnection: { connection: {} } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../env', () => ({
  env: { SMTP_HOST: 'h', SMTP_PORT: 25, SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: 'no-reply@ga10' },
}));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const sendMail = vi.fn();
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }));

const sendSignedWebhook = vi.fn().mockResolvedValue(undefined);
vi.mock('./delivery', () => ({ sendSignedWebhook }));

vi.mock('./cron-next', () => ({ computeNextRunAt: vi.fn(() => new Date('2030-01-01T00:00:00Z')) }));

// Prisma model fns.
const subFindUnique = vi.fn();
const execCreate = vi.fn();
const execUpdate = vi.fn();
const subUpdate = vi.fn();
const genCreate = vi.fn();
const genFindUniqueOrThrow = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    reportSubscription: { findUnique: subFindUnique, update: subUpdate },
    subscriptionExecution: { create: execCreate, update: execUpdate },
    generatedReport: { create: genCreate, findUniqueOrThrow: genFindUniqueOrThrow },
  },
}));

// BullMQ — capture the Worker handler; stub Queue/QueueEvents. The Queue's
// `.add` returns a job whose `waitUntilFinished` resolves (generation done).
const queueAdd = vi.fn().mockResolvedValue({ waitUntilFinished: vi.fn().mockResolvedValue(undefined) });
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
  Queue: vi.fn(() => ({ add: queueAdd })),
  QueueEvents: vi.fn(() => ({})),
}));

const fakeJob = (subscriptionId = 'sub-1') => ({ id: 'job-1', data: { subscriptionId } });

async function getHandler(): Promise<WorkerHandler> {
  await import('./report-subscription.job');
  const w = workers.find((x) => x.queueName === 'report-subscription');
  if (!w) throw new Error('report-subscription worker not registered');
  return w.handler;
}

const activeSub = {
  id: 'sub-1',
  userId: 'user-1',
  runAsService: false,
  status: 'ACTIVE',
  templateId: 'tpl-1',
  cronExpr: '0 9 * * *',
  timezone: 'UTC',
  name: 'Monthly',
  params: { ds1: { from: 'hoy' } },
  delivery: { channel: 'email', email: 'r@example.com' },
};

describe('report-subscription worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subFindUnique.mockResolvedValue(activeSub);
    execCreate.mockResolvedValue({ id: 'exec-1' });
    execUpdate.mockResolvedValue({});
    subUpdate.mockResolvedValue({});
    genCreate.mockResolvedValue({ id: 'gen-1' });
    genFindUniqueOrThrow.mockResolvedValue({
      id: 'gen-1',
      status: 'done',
      filePath: 'reports/gen-1.pdf',
      hash: 'abc123',
    });
    queueAdd.mockResolvedValue({ waitUntilFinished: vi.fn().mockResolvedValue(undefined) });
    sendMail.mockResolvedValue({ messageId: 'm-1' });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: vi.fn().mockResolvedValue({ resolvedData: { ds1: [] } }) }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('registers a Worker for the report-subscription queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'report-subscription')).toBe(true);
  });

  it('runs an active subscription: generates, emails, records success + emits', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    expect(genCreate).toHaveBeenCalledOnce();
    expect(queueAdd).toHaveBeenCalledWith('generate', expect.objectContaining({ templateId: 'tpl-1' }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'r@example.com' }));
    // Execution recorded success + schedule pointer forwarded.
    expect(execUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'success', generatedId: 'gen-1' }) }),
    );
    expect(subUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ nextRunAt: expect.any(Date) }) }),
    );
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'subscription:executed',
      expect.objectContaining({ status: 'success' }),
    );
  });

  it('records a skipped execution for an inactive subscription and does no work', async () => {
    subFindUnique.mockResolvedValue({ ...activeSub, status: 'PAUSED' });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(execCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'skipped' }) }),
    );
    expect(genCreate).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('returns silently when the subscription is missing', async () => {
    subFindUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob('missing'));
    expect(execCreate).not.toHaveBeenCalled();
    expect(genCreate).not.toHaveBeenCalled();
  });

  it('records failure + emits :failed when generation does not finish "done"', async () => {
    genFindUniqueOrThrow.mockResolvedValue({ id: 'gen-1', status: 'failed', filePath: null, errorMessage: 'boom' });
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('boom');

    expect(execUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'failed', errorMessage: 'boom' }) }),
    );
    // Schedule pointer still advanced after a failed run.
    expect(subUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ nextRunAt: expect.any(Date) }) }),
    );
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'subscription:executed',
      expect.objectContaining({ status: 'failed' }),
    );
  });

  it('delivers over webhook when the channel is webhook', async () => {
    subFindUnique.mockResolvedValue({
      ...activeSub,
      delivery: { channel: 'webhook', webhookUrl: 'https://hooks.example.com/x' },
    });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(sendMail).not.toHaveBeenCalled();
    expect(sendSignedWebhook).toHaveBeenCalledWith(
      'https://hooks.example.com/x',
      expect.objectContaining({ event: 'subscription.report.ready', subscriptionId: 'sub-1' }),
    );
  });
});
