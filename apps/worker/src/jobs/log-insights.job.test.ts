// Tests for the log-insights nightly job (Phase 4 — worker unit sweep).
//
// This job exports `runLogInsightsAnalysis` directly (no BullMQ Worker — it is
// invoked by the in-process scheduler). Prisma, the OpenAI client factory,
// Langfuse, the logger, and env are mocked so the test runs with no external
// dependencies. We import the function and assert the persisted insight.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../env', () => ({ env: { AI_MODEL: 'test-model' } }));

// Prisma — count / groupBy across four log tables + the insight write.
const systemCount = vi.fn();
const systemGroupBy = vi.fn();
const auditCount = vi.fn();
const auditGroupBy = vi.fn();
const appCount = vi.fn();
const appGroupBy = vi.fn();
const entityCount = vi.fn();
const entityGroupBy = vi.fn();
const appCreate = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    system_log: { count: systemCount, groupBy: systemGroupBy },
    audit_access_log: { count: auditCount, groupBy: auditGroupBy },
    unified_application_log: { count: appCount, groupBy: appGroupBy, create: appCreate },
    entity_audit_log: { count: entityCount, groupBy: entityGroupBy },
  },
}));

const chatCreate = vi.fn();
const hasAiKey = vi.fn();
vi.mock('../ai/openai-client', () => ({
  buildAiClient: vi.fn(() => ({ chat: { completions: { create: chatCreate } } })),
  hasAiKey,
}));

// Langfuse — null-safe in the job; return null so tracing is skipped.
vi.mock('../ai/langfuse', () => ({ getLangfuse: vi.fn(() => null) }));

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Seed sane defaults for every aggregate query so `aggregateLast24h` resolves.
function seedAggregates() {
  systemCount.mockResolvedValue(10);
  systemGroupBy
    .mockResolvedValueOnce([{ statusCode: 200, _count: { _all: 8 } }, { statusCode: null, _count: { _all: 2 } }]) // byStatus
    .mockResolvedValueOnce([{ errorMessage: 'boom', _count: { _all: 3 } }]); // topErrors
  auditCount.mockResolvedValue(5);
  auditGroupBy.mockResolvedValue([{ logType: 'read', _count: { _all: 5 } }]);
  appCount.mockResolvedValue(20);
  appGroupBy
    .mockResolvedValueOnce([{ level: 'info', _count: { _all: 18 } }]) // byLevel
    .mockResolvedValueOnce([{ module: 'auth', _count: { _all: 12 } }]); // byModule
  entityCount.mockResolvedValue(7);
  entityGroupBy
    .mockResolvedValueOnce([{ operation: 'create', _count: { _all: 4 } }]) // byOp
    .mockResolvedValueOnce([{ model: 'beneficiary', _count: { _all: 7 } }]); // byModel
}

async function run() {
  const mod = await import('./log-insights.job');
  await mod.runLogInsightsAnalysis();
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('log-insights nightly job', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hasAiKey.mockReturnValue(true);
    appCreate.mockResolvedValue({});
  });

  it('skips entirely when no AI key is configured', async () => {
    hasAiKey.mockReturnValue(false);
    await run();
    expect(systemCount).not.toHaveBeenCalled();
    expect(appCreate).not.toHaveBeenCalled();
  });

  it('aggregates 24h, calls the LLM, and persists the parsed insight', async () => {
    seedAggregates();
    chatCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'all good',
              anomalies: [{ type: 'spike', description: 'errors up' }],
              topModules: [{ module: 'auth', count: 12 }],
            }),
          },
        },
      ],
    });

    await run();

    const created = appCreate.mock.calls.at(-1)?.[0] as {
      data: {
        module: string;
        actionType: string;
        metadata: { summary: string; anomalies: unknown[]; topModules: unknown[] };
      };
    };
    expect(created.data.module).toBe('ai-insights');
    expect(created.data.actionType).toBe('nightly-analysis');
    expect(created.data.metadata.summary).toBe('all good');
    expect(created.data.metadata.anomalies).toHaveLength(1);
    expect(created.data.metadata.topModules).toEqual([{ module: 'auth', count: 12 }]);
  });

  it('falls back to aggregate top-modules when the LLM returns unparsable JSON', async () => {
    seedAggregates();
    chatCreate.mockResolvedValue({ choices: [{ message: { content: 'not json at all' } }] });

    await run();

    const created = appCreate.mock.calls.at(-1)?.[0] as {
      data: { metadata: { summary: string; anomalies: unknown[]; topModules: Array<{ module: string }> } };
    };
    expect(created.data.metadata.summary).toBe('');
    expect(created.data.metadata.anomalies).toEqual([]);
    // Fallback derives topModules from the app.byModule aggregate.
    expect(created.data.metadata.topModules[0]?.module).toBe('auth');
  });

  it('returns early (no persist) when the LLM call throws', async () => {
    seedAggregates();
    chatCreate.mockRejectedValue(new Error('openai down'));
    await run();
    expect(appCreate).not.toHaveBeenCalled();
  });

  it('returns early (no LLM call) when aggregation fails', async () => {
    systemCount.mockRejectedValue(new Error('db down'));
    await run();
    expect(chatCreate).not.toHaveBeenCalled();
    expect(appCreate).not.toHaveBeenCalled();
  });
});
