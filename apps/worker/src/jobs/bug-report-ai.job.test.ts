// Tests for the bug-report-ai worker job.
//
// BullMQ Worker, Redis, Prisma (incl. raw vector queries), and the embedding
// service are all mocked so the test runs with no external dependencies. We
// capture the Worker handler (mocked bullmq) and invoke it directly with a fake
// `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@prisma/client', () => ({ Prisma: {} }));

const embed = vi.fn();
vi.mock('../ai/embedding', () => ({
  embed,
  fmtVector: vi.fn((v: number[]) => `[${v.join(',')}]`),
}));

// Prisma model fns + raw query stubs (tagged templates → plain fns).
const bugFindUnique = vi.fn();
const bugUpdate = vi.fn();
const bugCount = vi.fn();
const executeRaw = vi.fn();
const queryRaw = vi.fn();
const roleFindMany = vi.fn();
const notificationCreateMany = vi.fn();
const userFindMany = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    bug_report: { findUnique: bugFindUnique, update: bugUpdate, count: bugCount },
    role_mapping: { findMany: roleFindMany },
    notification: { createMany: notificationCreateMany },
    user: { findMany: userFindMany },
    $executeRaw: executeRaw,
    $queryRaw: queryRaw,
  },
}));

// BullMQ — capture the Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = (bugReportId = 'bug-1') => ({
  id: 'job-1',
  data: { bugReportId },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./bug-report-ai.job');
  const w = workers.find((x) => x.queueName === 'bug-report-ai');
  if (!w) throw new Error('bug-report-ai worker not registered');
  return w.handler;
}

const bugRow = {
  id: 'bug-1',
  title: 'Crash',
  description: 'on save',
  severity: 'medium',
  pageUrl: 'https://app/forms/new',
  userId: 'user-1',
  createdAt: new Date('2026-06-27T10:00:00'), // daytime → no night boost
};

describe('bug-report-ai worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bugFindUnique.mockResolvedValue(bugRow);
    bugUpdate.mockResolvedValue({});
    bugCount.mockResolvedValue(0);
    executeRaw.mockResolvedValue(1);
    queryRaw.mockResolvedValue([]); // no similar rows by default
    roleFindMany.mockResolvedValue([]);
    notificationCreateMany.mockResolvedValue({ count: 0 });
    userFindMany.mockResolvedValue([]);
    embed.mockResolvedValue([0.1, 0.2, 0.3]);
  });

  it('registers a Worker for the bug-report-ai queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'bug-report-ai')).toBe(true);
  });

  it('embeds, persists the vector, and classifies priority when no duplicate', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    expect(embed).toHaveBeenCalledWith('Crash\non save');
    expect(executeRaw).toHaveBeenCalled(); // embedding UPDATE
    // medium severity (weight 1), no recurrence/role/night boosts → score 1 → 'low'.
    expect(bugUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { priority: 'low' } }),
    );
  });

  it('auto-marks a duplicate and stops (no priority classification)', async () => {
    // distance 0.05 → similarity 0.95 ≥ 0.9 threshold.
    queryRaw.mockResolvedValue([{ id: 'bug-orig', distance: 0.05 }]);
    const handler = await getHandler();
    await handler(fakeJob());

    expect(bugUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { duplicateOf: 'bug-orig', status: 'closed' } }),
    );
    // It returned early — priority update never fired.
    expect(bugUpdate).toHaveBeenCalledOnce();
  });

  it('continues classification when embedding fails (vector empty path)', async () => {
    embed.mockRejectedValue(new Error('ai down'));
    const handler = await getHandler();
    await handler(fakeJob());

    // No vector → skips the raw embedding/similarity queries, still classifies.
    expect(executeRaw).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
    expect(bugUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { priority: 'low' } }));
  });

  it('boosts priority for an admin reporter', async () => {
    embed.mockResolvedValue([]); // skip dup path; isolate the role boost
    roleFindMany.mockResolvedValue([{ role: { name: 'admin' } }]);
    // high severity (2) + admin (1) = 3 → 'high'.
    bugFindUnique.mockResolvedValue({ ...bugRow, severity: 'high' });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(bugUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { priority: 'high' } }));
  });

  it('dispatches a trend alert when 3+ recent reports share the route', async () => {
    embed.mockResolvedValue([]); // skip dup path
    bugCount
      .mockResolvedValueOnce(0) // recurrence count
      .mockResolvedValueOnce(4); // same-path trend count ≥ TREND_COUNT_MEDIUM
    userFindMany.mockResolvedValue([{ id: 'admin-1' }]);
    const handler = await getHandler();
    await handler(fakeJob());

    expect(notificationCreateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ userId: 'admin-1', type: 4 })],
        skipDuplicates: true,
      }),
    );
  });

  it('returns silently when the bug report is missing', async () => {
    bugFindUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob('missing'));
    expect(embed).not.toHaveBeenCalled();
    expect(bugUpdate).not.toHaveBeenCalled();
  });
});
