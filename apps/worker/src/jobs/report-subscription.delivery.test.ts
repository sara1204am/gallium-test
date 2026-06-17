/**
 * Contract tests for report-subscription delivery + scheduling (finding P1-4).
 *
 * BullMQ/Redis, Prisma, nodemailer and the signed-webhook helper are mocked so
 * the job's orchestration is exercised without external services. The four
 * contracts: (a) webhook channel POSTs an HMAC-signed payload; (b) an inactive
 * subscription records a `skipped` execution; (c) `nextRunAt` is persisted after
 * a run; (d) `runAsService` resolves data via the service account.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Module mocks ────────────────────────────────────────────────────────────

vi.mock('../redis', () => ({ redis: {}, bullmqConnection: { connection: {} } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../ws/hub', () => ({ hub: { emit: vi.fn() } }));
vi.mock('../env', () => ({
  env: { SMTP_HOST: 'localhost', SMTP_PORT: 1025, SMTP_FROM: 'no-reply@test', JWT_SECRET: 'x'.repeat(32) },
}));

const waitUntilFinished = vi.fn().mockResolvedValue(undefined);
const queueAdd = vi.fn().mockResolvedValue({ waitUntilFinished });
vi.mock('bullmq', () => ({
  Queue: vi.fn().mockImplementation(() => ({ add: queueAdd })),
  QueueEvents: vi.fn().mockImplementation(() => ({})),
  Worker: vi.fn().mockImplementation(() => ({ on: vi.fn() })),
}));

const sendMail = vi.fn().mockResolvedValue({});
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }));

const sendSignedWebhook = vi.fn().mockResolvedValue(undefined);
vi.mock('./delivery', () => ({ sendSignedWebhook: (...a: unknown[]) => sendSignedWebhook(...a) }));

const prismaMock = {
  reportSubscription: { findUnique: vi.fn(), update: vi.fn().mockResolvedValue({}) },
  subscriptionExecution: { create: vi.fn().mockResolvedValue({ id: 'exec-1' }), update: vi.fn().mockResolvedValue({}) },
  generatedReport: { create: vi.fn(), findUniqueOrThrow: vi.fn() },
};
vi.mock('../prisma', () => ({ prisma: prismaMock }));

// ─── Helpers ─────────────────────────────────────────────────────────────────

const baseSub = {
  id: 'sub-1',
  name: 'Monthly report',
  templateId: 'tpl-1',
  userId: 'owner-9',
  cronExpr: '0 9 1 * *',
  timezone: 'America/La_Paz',
  params: {},
  status: 'ACTIVE',
  runAsService: false,
  delivery: { channel: 'email', email: 'to@test.com' },
};

const doneReport = { id: 'gen-1', status: 'done', filePath: 's3/key.pdf', hash: 'abc123', errorMessage: null };

// Parse the JSON body of the Nth fetch call (the internal resolve POST).
function fetchBody(n: number): Record<string, unknown> {
  const init = vi.mocked(fetch).mock.calls[n]?.[1] as RequestInit | undefined;
  return JSON.parse((init?.body as string) ?? '{}');
}

function mockActiveRun(overrides: Record<string, unknown> = {}) {
  prismaMock.reportSubscription.findUnique.mockResolvedValue({ ...baseSub, ...overrides });
  prismaMock.generatedReport.create.mockResolvedValue({ id: 'gen-1' });
  prismaMock.generatedReport.findUniqueOrThrow.mockResolvedValue(doneReport);
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.reportSubscription.update.mockResolvedValue({});
  prismaMock.subscriptionExecution.create.mockResolvedValue({ id: 'exec-1' });
  prismaMock.subscriptionExecution.update.mockResolvedValue({});
  // resolveReportData hits the internal endpoint over fetch.
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ resolvedData: { tpl: [] } }),
  }));
});

// ─── (a) webhook delivery is HMAC-signed ───────────────────────────────────────

describe('subscription webhook delivery', () => {
  it('POSTs an HMAC-signed webhook when channel is webhook', async () => {
    const { runSubscriptionJob } = await import('./report-subscription.job');
    mockActiveRun({ delivery: { channel: 'webhook', webhookUrl: 'https://hooks.test/x' } });

    await runSubscriptionJob('sub-1');

    expect(sendSignedWebhook).toHaveBeenCalledOnce();
    const [url, payload] = sendSignedWebhook.mock.calls[0] ?? [];
    expect(url).toBe('https://hooks.test/x');
    expect(payload).toMatchObject({ event: 'subscription.report.ready', reportId: 'gen-1', hash: 'abc123' });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('sends email (not webhook) when channel is email', async () => {
    const { runSubscriptionJob } = await import('./report-subscription.job');
    mockActiveRun({ delivery: { channel: 'email', email: 'to@test.com' } });

    await runSubscriptionJob('sub-1');

    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendSignedWebhook).not.toHaveBeenCalled();
  });
});

// ─── (b) inactive → skipped execution ──────────────────────────────────────────

describe('inactive subscription', () => {
  it('records a skipped execution and does not generate', async () => {
    const { runSubscriptionJob } = await import('./report-subscription.job');
    prismaMock.reportSubscription.findUnique.mockResolvedValue({ ...baseSub, status: 'PAUSED' });

    await runSubscriptionJob('sub-1');

    expect(prismaMock.subscriptionExecution.create).toHaveBeenCalledWith({
      data: { subscriptionId: 'sub-1', status: 'skipped' },
    });
    expect(queueAdd).not.toHaveBeenCalled();
  });
});

// ─── (c) nextRunAt persisted ───────────────────────────────────────────────────

describe('schedule pointer', () => {
  it('persists a Date nextRunAt after a successful run', async () => {
    const { runSubscriptionJob } = await import('./report-subscription.job');
    mockActiveRun();

    await runSubscriptionJob('sub-1');

    const update = prismaMock.reportSubscription.update.mock.calls.find(
      (c) => 'nextRunAt' in (c[0] as { data: Record<string, unknown> }).data,
    );
    const data = (update?.[0] as { data: { nextRunAt: Date; lastRunAt: Date } } | undefined)?.data;
    expect(data?.nextRunAt).toBeInstanceOf(Date);
    expect(data?.lastRunAt).toBeInstanceOf(Date);
  });
});

// ─── (d) runAsService uses the service account ─────────────────────────────────

describe('runAsService', () => {
  it('resolves data via the service account, not the owner', async () => {
    const { runSubscriptionJob, SERVICE_ACCOUNT_USER_ID } = await import('./report-subscription.job');
    mockActiveRun({ runAsService: true });

    await runSubscriptionJob('sub-1');

    const body = fetchBody(0);
    expect(body.userId).toBe(SERVICE_ACCOUNT_USER_ID);
    expect(body.userId).not.toBe('owner-9');

    // The enqueued generate job carries the same service identity.
    expect(queueAdd.mock.calls[0]?.[1]).toMatchObject({ userId: SERVICE_ACCOUNT_USER_ID });
  });

  it('resolves data via the owner when runAsService is false', async () => {
    const { runSubscriptionJob } = await import('./report-subscription.job');
    mockActiveRun({ runAsService: false });

    await runSubscriptionJob('sub-1');

    expect(fetchBody(0).userId).toBe('owner-9');
  });
});
