// Tests for the bug-report-analytics worker (aggregate + optional LLM summary).
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const groupBy = vi.fn();
const cacheCreate = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    bug_report: { groupBy },
    bug_report_analytics_cache: { create: cacheCreate },
  },
}));

const complete = vi.fn();
vi.mock('../ai/llm', () => ({ complete }));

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
  data: { requestedBy: 'u-1' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./bug-report-analytics.job');
  const w = workers.find((x) => x.queueName === 'bug-report-analytics');
  if (!w) throw new Error('bug-report-analytics worker not registered');
  return w.handler;
}

// groupBy is called 4x: status, priority, severity, route.
function mockGroups(opts: { total?: boolean } = {}) {
  const status = opts.total
    ? [
        { status: 'open', _count: { _all: 3 } },
        { status: 'in_progress', _count: { _all: 1 } },
        { status: 'resolved', _count: { _all: 2 } },
      ]
    : [];
  groupBy
    .mockResolvedValueOnce(status) // byStatus
    .mockResolvedValueOnce([{ priority: 'high', _count: { _all: 2 } }]) // byPriority
    .mockResolvedValueOnce([{ severity: 'critical', _count: { _all: 1 } }]) // bySeverity
    .mockResolvedValueOnce([{ pageUrl: '/x', _count: { _all: 4 } }]); // byRoute
}

describe('bug-report-analytics worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BUG_REPORT_ANALYTICS_BUDGET_ENABLED;
    cacheCreate.mockResolvedValue({});
  });

  it('aggregates KPIs and caches the payload (no reports → no AI call)', async () => {
    mockGroups({ total: false });
    const handler = await getHandler();
    const res = (await handler(fakeJob())) as { payload: { kpis: { total: number }; aiAnalysis: string | null } };

    expect(res.payload.kpis.total).toBe(0);
    expect(res.payload.aiAnalysis).toBeNull();
    expect(complete).not.toHaveBeenCalled();
    expect(cacheCreate).toHaveBeenCalledOnce();
    const cached = cacheCreate.mock.calls[0]?.[0] as { data: { expiresAt: Date } };
    expect(cached.data.expiresAt).toBeInstanceOf(Date);
  });

  it('calls the LLM and stores its analysis when reports exist', async () => {
    mockGroups({ total: true });
    complete.mockResolvedValue('AI summary');
    const handler = await getHandler();
    const res = (await handler(fakeJob())) as { payload: { kpis: { total: number; open: number }; aiAnalysis: string | null } };

    expect(complete).toHaveBeenCalledOnce();
    expect(res.payload.aiAnalysis).toBe('AI summary');
    expect(res.payload.kpis.total).toBe(6);
    expect(res.payload.kpis.open).toBe(3);
  });

  it('still caches with null analysis when the LLM call fails', async () => {
    mockGroups({ total: true });
    complete.mockRejectedValue(new Error('llm down'));
    const handler = await getHandler();
    const res = (await handler(fakeJob())) as { payload: { aiAnalysis: string | null } };

    expect(res.payload.aiAnalysis).toBeNull();
    expect(cacheCreate).toHaveBeenCalledOnce();
  });

  it('skips the LLM call when the budget flag disables it', async () => {
    process.env.BUG_REPORT_ANALYTICS_BUDGET_ENABLED = 'false';
    vi.resetModules(); // SKIP_BUDGET is read at module load
    mockGroups({ total: true });
    await import('./bug-report-analytics.job');
    const w = workers.filter((x) => x.queueName === 'bug-report-analytics').at(-1);
    await w!.handler(fakeJob());
    expect(complete).not.toHaveBeenCalled();
  });
});
