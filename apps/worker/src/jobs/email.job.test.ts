// Tests for the email worker job's idempotency guard (quality-audit F2).
//
// BullMQ Worker, Redis, the logger, env, and nodemailer are mocked so the test
// runs with no external dependencies. We capture the Worker handler (mocked
// bullmq) and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
const redisGet = vi.fn();
const redisSet = vi.fn();
vi.mock('../redis', () => ({ redis: { get: redisGet, set: redisSet } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../env', () => ({
  env: { SMTP_HOST: 'h', SMTP_PORT: 25, SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: 'no-reply@ga10' },
}));

const sendMail = vi.fn();
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const jobData = { to: 'user@example.com', subject: 'Hi', text: 't', html: '<p>t</p>' };
const fakeJob = () => ({ id: 'job-1', data: jobData });

async function getHandler(): Promise<WorkerHandler> {
  await import('./email.job');
  const w = workers.find((x) => x.queueName === 'email');
  if (!w) throw new Error('email worker not registered');
  return w.handler;
}

describe('email worker idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redisGet.mockResolvedValue(null);
    redisSet.mockResolvedValue('OK');
    sendMail.mockResolvedValue({ messageId: 'm-1' });
  });

  it('sends the mail and records the sent-marker on a first run', async () => {
    const handler = await getHandler();
    await handler(fakeJob());
    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'user@example.com' }));
    // Marker keyed by job.id, with a bounded TTL.
    expect(redisSet).toHaveBeenCalledWith('email:sent:job-1', '1', 'EX', 86_400);
  });

  it('skips the resend on an idempotent retry (marker already set)', async () => {
    redisGet.mockResolvedValue('1');
    const handler = await getHandler();
    await handler(fakeJob());
    expect(sendMail).not.toHaveBeenCalled();
    expect(redisSet).not.toHaveBeenCalled();
  });

  it('does NOT record the marker when the send fails (so the retry still fires)', async () => {
    sendMail.mockRejectedValue(new Error('smtp down'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('smtp down');
    expect(redisSet).not.toHaveBeenCalled();
  });
});
