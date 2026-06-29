// Tests for the report-broadcast worker job.
//
// BullMQ (Worker/Queue/QueueEvents), Redis, Prisma, nodemailer, the webhook
// delivery helper, the render-dedup coordinator, and the hub are all mocked so
// the test runs with no external dependencies. We capture the Worker handler
// (mocked bullmq) and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
const redisPublish = vi.fn().mockResolvedValue(1);
vi.mock('../redis', () => ({
  redis: { publish: redisPublish },
  bullmqConnection: { connection: {} },
}));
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

// Render-dedup — default: this caller renders fresh.
const claimOrWaitRender = vi.fn().mockResolvedValue({ mode: 'render' });
const publishRenderResult = vi.fn().mockResolvedValue(undefined);
const releaseRender = vi.fn().mockResolvedValue(undefined);
vi.mock('./report-render-dedup', () => ({
  renderDedupKey: vi.fn(() => 'dedup-key'),
  claimOrWaitRender,
  publishRenderResult,
  releaseRender,
}));

// Prisma model fns.
const recipientFindUnique = vi.fn();
const recipientUpdate = vi.fn();
const genCreate = vi.fn();
const genFindUniqueOrThrow = vi.fn();
const genFindUnique = vi.fn();
const broadcastingUpdate = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    broadcastRecipient: { findUnique: recipientFindUnique, update: recipientUpdate },
    generatedReport: { create: genCreate, findUniqueOrThrow: genFindUniqueOrThrow, findUnique: genFindUnique },
    broadcasting: { update: broadcastingUpdate },
  },
}));

// BullMQ — capture the Worker handler; stub Queue/QueueEvents.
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

const jobData = {
  broadcastId: 'bc-1',
  recipientId: 'rcpt-1',
  templateId: 'tpl-1',
  resolvedData: { ds1: [] },
  delivery: { channel: 'email', email: 'r@example.com' },
};
const fakeJob = (data: Partial<typeof jobData> = {}) => ({ id: 'job-1', data: { ...jobData, ...data } });

async function getHandler(): Promise<WorkerHandler> {
  await import('./report-broadcast.job');
  const w = workers.find((x) => x.queueName === 'report-broadcast');
  if (!w) throw new Error('report-broadcast worker not registered');
  return w.handler;
}

describe('report-broadcast worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recipientFindUnique.mockResolvedValue({
      id: 'rcpt-1',
      name: 'Alice',
      status: 'pending',
      externalId: 'ext-1',
    });
    recipientUpdate.mockResolvedValue({});
    genCreate.mockResolvedValue({ id: 'gen-1' });
    genFindUniqueOrThrow.mockResolvedValue({
      id: 'gen-1',
      status: 'done',
      filePath: 'reports/gen-1.pdf',
      hash: 'abc',
    });
    claimOrWaitRender.mockResolvedValue({ mode: 'render' });
    queueAdd.mockResolvedValue({ waitUntilFinished: vi.fn().mockResolvedValue(undefined) });
    broadcastingUpdate.mockResolvedValue({ sentCount: 1, failedCount: 0, totalCount: 2 });
    sendMail.mockResolvedValue({ messageId: 'm-1' });
  });

  it('registers a Worker for the report-broadcast queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'report-broadcast')).toBe(true);
  });

  it('renders, emails, marks recipient sent, and publishes progress', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'r@example.com' }));
    expect(recipientUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'sent', generatedId: 'gen-1' }) }),
    );
    // sentCount incremented, progress published + emitted.
    expect(broadcastingUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { sentCount: { increment: 1 } } }),
    );
    expect(redisPublish).toHaveBeenCalledWith('broadcast:bc-1', expect.any(String));
    expect(hubEmit).toHaveBeenCalledWith(
      'broadcast:bc-1',
      'broadcast:progress',
      expect.objectContaining({ status: 'sent' }),
    );
    // Batch complete (1 + 0 >= 2 is false here → totalCount 2 not reached), so no done flip.
    expect(publishRenderResult).toHaveBeenCalledOnce();
  });

  it('reuses an identical render instead of generating', async () => {
    claimOrWaitRender.mockResolvedValue({ mode: 'reuse', result: { generatedReportId: 'gen-9' } });
    genFindUnique.mockResolvedValue({ id: 'gen-9', status: 'done', filePath: 'reports/gen-9.pdf', hash: 'h9' });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(genCreate).not.toHaveBeenCalled();
    expect(queueAdd).not.toHaveBeenCalled();
    expect(recipientUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'sent', generatedId: 'gen-9' }) }),
    );
  });

  it('skips a recipient that is not pending', async () => {
    recipientFindUnique.mockResolvedValue({ id: 'rcpt-1', name: 'Alice', status: 'sent' });
    const handler = await getHandler();
    await handler(fakeJob());
    expect(genCreate).not.toHaveBeenCalled();
    expect(broadcastingUpdate).not.toHaveBeenCalled();
  });

  it('returns silently when the recipient is missing', async () => {
    recipientFindUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(claimOrWaitRender).not.toHaveBeenCalled();
  });

  it('marks the recipient failed, increments failedCount, and re-throws on render error', async () => {
    genFindUniqueOrThrow.mockResolvedValue({ id: 'gen-1', status: 'failed', errorMessage: 'render boom' });
    broadcastingUpdate.mockResolvedValue({ sentCount: 0, failedCount: 1, totalCount: 2 });
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow('render boom');
    expect(recipientUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'failed', errorMessage: 'render boom' }) }),
    );
    expect(releaseRender).toHaveBeenCalledWith('dedup-key');
    expect(broadcastingUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { failedCount: { increment: 1 } } }),
    );
  });

  it('flips the broadcast to done when the last recipient completes', async () => {
    broadcastingUpdate
      .mockResolvedValueOnce({ sentCount: 2, failedCount: 0, totalCount: 2 }) // increment call
      .mockResolvedValueOnce({}); // status flip call
    const handler = await getHandler();
    await handler(fakeJob());

    expect(broadcastingUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'done' }) }),
    );
  });
});
