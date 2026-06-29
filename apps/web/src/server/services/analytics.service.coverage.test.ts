/**
 * Coverage-gap tests for analytics.service.ts. The existing
 * `analytics.service.test.ts` covers the pure helpers + caseKpis/riskDistribution
 * scope-passing. This file fills the remaining service functions and the
 * untested `bucketByWeek` pure helper.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/redis', () => ({ redis: { exists: vi.fn(), get: vi.fn(), set: vi.fn() } }));
vi.mock('@/server/prisma', () => ({ prisma: {} }));
vi.mock('@/server/prisma-replica', () => ({ prismaReplica: null }));

const mockEnforce = vi.fn().mockResolvedValue(true);
vi.mock('@/server/auth/acl', () => ({ enforce: (...args: unknown[]) => mockEnforce(...args) }));

const mockResolveOfficeScope = vi.fn().mockResolvedValue(undefined);
vi.mock('@/server/auth/office-scope', () => ({
  resolveOfficeScope: (...args: unknown[]) => mockResolveOfficeScope(...args),
}));

const mockCaseStatusCounts = vi.fn().mockResolvedValue([]);
const mockFormStatusBreakdown = vi.fn().mockResolvedValue([]);
const mockMonthlyCounts = vi.fn();
vi.mock('@/server/repositories/beneficiary.repository', () => ({
  groupByRiskLevel: vi.fn().mockResolvedValue([]),
  groupByOfficeRisk: vi.fn().mockResolvedValue([]),
  trendByDay: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/server/repositories/case-analytics.repository', () => ({
  caseStatusCounts: (...a: unknown[]) => mockCaseStatusCounts(...a),
  activeCaseCount: vi.fn().mockResolvedValue(0),
  activeEnrollmentBeneficiaryCount: vi.fn().mockResolvedValue(0),
  formsPendingValidationCount: vi.fn().mockResolvedValue(0),
  enrollmentsByService: vi.fn().mockResolvedValue([]),
  casesPerOffice: vi.fn().mockResolvedValue([]),
  formStatusBreakdown: (...a: unknown[]) => mockFormStatusBreakdown(...a),
  newIntakesByWeek: vi.fn().mockResolvedValue([]),
  formsFinalizedByWeek: vi.fn().mockResolvedValue([]),
  activityHoursByWeek: vi.fn().mockResolvedValue([]),
  formsFinalizedThisWeek: vi.fn().mockResolvedValue(0),
  avgDaysToFinalize: vi.fn().mockResolvedValue(null),
  caseloadSnapshotRows: vi.fn().mockResolvedValue([]),
  ageGenderRows: vi.fn().mockResolvedValue([]),
  monthlyCounts: (...a: unknown[]) => mockMonthlyCounts(...a),
}));
vi.mock('@/server/repositories/outcome-analytics.repository', () => ({
  measurementsForRollup: vi.fn().mockResolvedValue([]),
  engagementsByPathway: vi.fn().mockResolvedValue([]),
}));

import {
  bucketByWeek,
  casesByStatus,
  formStatusBreakdownChart,
  recentTeamActivity,
  monthlyStats,
} from './analytics.service';
import type { RequestContext } from '@/server/http/context';

function makeCtx(): RequestContext {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prisma: {
      office: { findMany: vi.fn().mockResolvedValue([]) },
      unified_application_log: { findMany: vi.fn().mockResolvedValue([]) },
      user: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as RequestContext['prisma'],
    prismaReplica: null,
    redis: {} as unknown as RequestContext['redis'],
    qc: {} as unknown as RequestContext['qc'],
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() } as unknown as RequestContext['logger'],
    user: { id: 'u1', email: 'admin@ga10.com', roles: ['admin'], officeIds: [] },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEnforce.mockResolvedValue(true);
  mockResolveOfficeScope.mockResolvedValue(undefined);
});

// ── bucketByWeek (pure) ─────────────────────────────────────────────────────────

describe('bucketByWeek', () => {
  it('returns an empty map for no rows', () => {
    expect(bucketByWeek([]).size).toBe(0);
  });

  it('groups rows that fall in the same ISO week and splits distinct weeks', () => {
    const rows = [
      { measuredOn: new Date('2026-01-05') }, // W02
      { measuredOn: new Date('2026-01-07') }, // W02
      { measuredOn: new Date('2026-01-15') }, // W03
    ];
    const map = bucketByWeek(rows);
    expect(map.size).toBe(2);
    expect(map.get('2026-W02')).toHaveLength(2);
    expect(map.get('2026-W03')).toHaveLength(1);
  });
});

// ── casesByStatus ───────────────────────────────────────────────────────────────

describe('casesByStatus', () => {
  it('sorts descending by count and maps null status to (none)', async () => {
    mockCaseStatusCounts.mockResolvedValue([
      { caseStatus: 'open', count: 2 },
      { caseStatus: null, count: 9 },
    ]);
    const res = await casesByStatus(makeCtx());
    expect(res.chartType).toBe('pie');
    expect(res.labels).toEqual(['(none)', 'open']);
    expect(res.values).toEqual([9, 2]);
  });

  it('denies when enforce returns false', async () => {
    mockEnforce.mockResolvedValue(false);
    await expect(casesByStatus(makeCtx())).rejects.toMatchObject({ code: 'analytics_read_denied' });
  });
});

// ── formStatusBreakdownChart ─────────────────────────────────────────────────────

describe('formStatusBreakdownChart', () => {
  it('maps known statuses to labels and null/unknown to "Not started"', async () => {
    mockFormStatusBreakdown.mockResolvedValue([
      { formStatus: 'approved', count: 5 },
      { formStatus: null, count: 3 },
    ]);
    const res = await formStatusBreakdownChart(makeCtx());
    expect(res.labels).toEqual(['Approved', 'Not started']);
    expect(res.values).toEqual([5, 3]);
  });
});

// ── recentTeamActivity ───────────────────────────────────────────────────────────

describe('recentTeamActivity', () => {
  it('admin scope queries unfiltered and resolves actor display names', async () => {
    const ctx = makeCtx();
    vi.mocked(ctx.prisma.unified_application_log.findMany).mockResolvedValue([
      { module: 'benef', userId: 'u9', actionType: 'create', metadata: { target: 'Ana' }, createdAt: new Date('2026-06-01T00:00:00Z') },
    ] as never);
    vi.mocked(ctx.prisma.user.findMany).mockResolvedValue([
      { id: 'u9', firstName: 'Bob', lastName: 'Lee', email: 'b@x.com' },
    ] as never);

    const res = await recentTeamActivity(ctx, 5);
    expect(ctx.prisma.unified_application_log.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, take: 5 }),
    );
    expect(res[0]).toMatchObject({ actor: 'Bob Lee', action: 'create', target: 'Ana' });
  });

  it('scoped (non-admin) user filters the feed to their own userId', async () => {
    mockResolveOfficeScope.mockResolvedValue(['o1']); // non-admin
    const ctx = makeCtx();
    await recentTeamActivity(ctx);
    expect(ctx.prisma.unified_application_log.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1' } }),
    );
  });
});

// ── monthlyStats ─────────────────────────────────────────────────────────────────

describe('monthlyStats', () => {
  it('builds the YYYY-MM label and forwards a UTC month window to the repo', async () => {
    mockMonthlyCounts.mockResolvedValue({
      newBeneficiaries: 1,
      enrollmentsStarted: 2,
      enrollmentsClosed: 0,
      formsApproved: 4,
      activityHours: 8,
    });
    const ctx = makeCtx();
    const res = await monthlyStats(ctx, { year: 2026, month: 3 });
    expect(res.month).toBe('2026-03');
    expect(res.newBeneficiaries).toBe(1);
    const [, opts] = mockMonthlyCounts.mock.calls[0]!;
    expect(opts.start.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(opts.end.toISOString()).toBe('2026-04-01T00:00:00.000Z');
  });
});
