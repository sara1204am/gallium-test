// Unit tests for analytics.service — REQ-19 Phase 5 additions (rates + trend).
// Prisma is mocked at the boundary: `groupBy` returns canned status counts and
// `$queryRaw` returns canned rows. No DB, no network.

import { describe, it, expect, vi } from 'vitest';
import { getFormAnalytics } from './analytics.service';
import { NotFoundError } from '../../http/errors';

// ─── Prisma mock builder ──────────────────────────────────────────────────────

interface PrismaOverrides {
  form?: object | null;
  statusCounts?: Array<{ status: string; _count: { _all: number } }>;
  distribution?: Array<{ fieldKey: string; code: string | null; _count: { _all: number } }>;
  numericRows?: unknown[];
  trendRows?: Array<{ day: Date | string; submitted: bigint }>;
}

function buildPrisma(overrides: PrismaOverrides = {}) {
  const form = overrides.form !== undefined ? overrides.form : { id: 'fd-1' };
  const numericRows = overrides.numericRows ?? [];
  const trendRows = overrides.trendRows ?? [];

  // `$queryRaw` is a tagged template — first call (numerics), second call (trend).
  // We discriminate by call order so each query gets its canned rows.
  let rawCallCount = 0;
  const $queryRaw = vi.fn().mockImplementation(() => {
    rawCallCount += 1;
    return Promise.resolve(rawCallCount === 1 ? numericRows : trendRows);
  });

  return {
    form_definition: {
      findUnique: vi.fn().mockResolvedValue(form),
    },
    form_response: {
      groupBy: vi.fn().mockResolvedValue(overrides.statusCounts ?? []),
    },
    form_field_value: {
      groupBy: vi.fn().mockResolvedValue(overrides.distribution ?? []),
    },
    $queryRaw,
  } as unknown as import('@prisma/client').PrismaClient;
}

function buildCtx(prisma: import('@prisma/client').PrismaClient) {
  return {
    requestId: 'req-1',
    ip: '127.0.0.1',
    prisma,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u-1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
  } as import('../../http/context').RequestContext;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('getFormAnalytics — form lookup', () => {
  it('throws NotFoundError when the form does not exist', async () => {
    const ctx = buildCtx(buildPrisma({ form: null }));
    await expect(getFormAnalytics(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('getFormAnalytics — rates (completion / abandonment)', () => {
  it('computes completionRate and abandonmentRate rounded to 4 decimals', async () => {
    const ctx = buildCtx(
      buildPrisma({
        statusCounts: [
          { status: 'submitted', _count: { _all: 2 } },
          { status: 'draft', _count: { _all: 1 } },
        ],
      }),
    );
    const result = await getFormAnalytics(ctx, 'fd-1');

    expect(result.totals).toEqual({ all: 3, submitted: 2, drafts: 1 });
    // 2/3 = 0.6667, 1/3 = 0.3333 (rounded to 4 decimals)
    expect(result.rates).toEqual({ completionRate: 0.6667, abandonmentRate: 0.3333 });
  });

  it('returns 0 rates when there are no responses (no div-by-zero)', async () => {
    const ctx = buildCtx(buildPrisma({ statusCounts: [] }));
    const result = await getFormAnalytics(ctx, 'fd-1');

    expect(result.totals.all).toBe(0);
    expect(result.rates).toEqual({ completionRate: 0, abandonmentRate: 0 });
  });

  it('reports a fully-completed form as rate 1 / 0', async () => {
    const ctx = buildCtx(
      buildPrisma({ statusCounts: [{ status: 'submitted', _count: { _all: 5 } }] }),
    );
    const result = await getFormAnalytics(ctx, 'fd-1');

    expect(result.rates).toEqual({ completionRate: 1, abandonmentRate: 0 });
  });
});

describe('getFormAnalytics — trend', () => {
  it('maps $queryRaw rows to { date: YYYY-MM-DD, submitted: number } ascending', async () => {
    const ctx = buildCtx(
      buildPrisma({
        statusCounts: [{ status: 'submitted', _count: { _all: 5 } }],
        trendRows: [
          { day: new Date('2026-06-10T00:00:00.000Z'), submitted: 2n },
          { day: new Date('2026-06-11T00:00:00.000Z'), submitted: 3n },
        ],
      }),
    );
    const result = await getFormAnalytics(ctx, 'fd-1');

    expect(result.trend).toEqual([
      { date: '2026-06-10', submitted: 2 },
      { date: '2026-06-11', submitted: 3 },
    ]);
    // bigint must be converted to a real number, not left as bigint.
    expect(typeof result.trend[0]?.submitted).toBe('number');
  });

  it('returns an empty trend when there are no submissions in the window', async () => {
    const ctx = buildCtx(buildPrisma({ trendRows: [] }));
    const result = await getFormAnalytics(ctx, 'fd-1');
    expect(result.trend).toEqual([]);
  });

  it('handles a string-shaped day value from the driver', async () => {
    const ctx = buildCtx(
      buildPrisma({
        trendRows: [{ day: '2026-06-12T00:00:00.000Z', submitted: 7n }],
      }),
    );
    const result = await getFormAnalytics(ctx, 'fd-1');
    expect(result.trend).toEqual([{ date: '2026-06-12', submitted: 7 }]);
  });
});

describe('getFormAnalytics — additive: existing fields preserved', () => {
  it('still returns formId, totals, perField and numerics', async () => {
    const ctx = buildCtx(
      buildPrisma({
        statusCounts: [{ status: 'submitted', _count: { _all: 1 } }],
        distribution: [{ fieldKey: 'color', code: 'red', _count: { _all: 4 } }],
        numericRows: [{ field_key: 'age', count: 2n, avg: 30, min: 20, max: 40, median: 30 }],
      }),
    );
    const result = await getFormAnalytics(ctx, 'fd-1');

    expect(result.formId).toBe('fd-1');
    expect(result.perField).toEqual([
      { fieldKey: 'color', distinct: 1, topValues: [{ value: 'red', count: 4 }] },
    ]);
    expect(result.numerics).toEqual([
      { fieldKey: 'age', count: 2, avg: 30, min: 20, max: 40, median: 30 },
    ]);
  });
});
