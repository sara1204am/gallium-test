/**
 * Additional coverage for analytics.service.ts — targets exported service
 * functions NOT exercised by analytics.service.test.ts (which covers the pure
 * helpers + caseKpis + riskDistribution).
 *
 * Here we cover:
 *  - casesByStatus            (chart sort + (none) label)
 *  - casesPerOfficeChart      (office-name resolution)
 *  - riskByOffice             (grouping + name resolution)
 *  - avgOutcomeImprovement    (requireOutcomeRead path + KPI shaping)
 *  - outcomeChangeByIndicator (outcome auth + chart)
 *  - riskTrend                (outcome auth + computeRiskTrend wiring)
 *  - monthlyStats             (month window + DTO)
 *  - recentTeamActivity       (admin vs scoped where, actor resolution)
 *
 * Mock strategy mirrors analytics.service.test.ts: controllable enforce +
 * office-scope, repos mocked at the module boundary, fake ctx with a fake
 * prisma exposing only the model methods the service touches.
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
const mockCasesPerOffice = vi.fn().mockResolvedValue([]);
const mockGroupByOfficeRisk = vi.fn().mockResolvedValue([]);
const mockMonthlyCounts = vi.fn().mockResolvedValue({
  newBeneficiaries: 0,
  enrollmentsStarted: 0,
  enrollmentsClosed: 0,
  formsApproved: 0,
  activityHours: 0,
});
const mockMeasurementsForRollup = vi.fn().mockResolvedValue([]);

vi.mock('@/server/repositories/beneficiary.repository', () => ({
  groupByRiskLevel: vi.fn().mockResolvedValue([]),
  groupByOfficeRisk: (...args: unknown[]) => mockGroupByOfficeRisk(...args),
  trendByDay: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/server/repositories/case-analytics.repository', () => ({
  caseStatusCounts: (...args: unknown[]) => mockCaseStatusCounts(...args),
  activeCaseCount: vi.fn().mockResolvedValue(0),
  activeEnrollmentBeneficiaryCount: vi.fn().mockResolvedValue(0),
  formsPendingValidationCount: vi.fn().mockResolvedValue(0),
  enrollmentsByService: vi.fn().mockResolvedValue([]),
  casesPerOffice: (...args: unknown[]) => mockCasesPerOffice(...args),
  formStatusBreakdown: vi.fn().mockResolvedValue([]),
  newIntakesByWeek: vi.fn().mockResolvedValue([]),
  formsFinalizedByWeek: vi.fn().mockResolvedValue([]),
  activityHoursByWeek: vi.fn().mockResolvedValue([]),
  formsFinalizedThisWeek: vi.fn().mockResolvedValue(0),
  avgDaysToFinalize: vi.fn().mockResolvedValue(null),
  caseloadSnapshotRows: vi.fn().mockResolvedValue([]),
  ageGenderRows: vi.fn().mockResolvedValue([]),
  monthlyCounts: (...args: unknown[]) => mockMonthlyCounts(...args),
}));

vi.mock('@/server/repositories/outcome-analytics.repository', () => ({
  measurementsForRollup: (...args: unknown[]) => mockMeasurementsForRollup(...args),
  engagementsByPathway: vi.fn().mockResolvedValue([]),
}));

import {
  casesByStatus,
  casesPerOfficeChart,
  riskByOffice,
  avgOutcomeImprovement,
  outcomeChangeByIndicator,
  riskTrend,
  monthlyStats,
  recentTeamActivity,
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

describe('casesByStatus', () => {
  it('sorts descending and maps null status to (none)', async () => {
    mockCaseStatusCounts.mockResolvedValue([
      { caseStatus: 'open', count: 3 },
      { caseStatus: null, count: 9 },
    ]);
    const ctx = makeCtx();
    const result = await casesByStatus(ctx);
    expect(result.chartType).toBe('pie');
    expect(result.labels[0]).toBe('(none)'); // highest count first
    expect(result.values).toEqual([9, 3]);
  });

  it('throws ForbiddenError when case read is denied', async () => {
    mockEnforce.mockResolvedValue(false);
    await expect(casesByStatus(makeCtx())).rejects.toMatchObject({ code: 'analytics_read_denied' });
  });
});

describe('casesPerOfficeChart', () => {
  it('resolves office names and sorts by count', async () => {
    mockCasesPerOffice.mockResolvedValue([
      { officeId: 'o1', count: 2 },
      { officeId: 'o2', count: 7 },
    ]);
    const ctx = makeCtx();
    (ctx.prisma.office.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: 'o1', name: 'North' },
      { id: 'o2', name: 'South' },
    ]);
    const result = await casesPerOfficeChart(ctx);
    expect(result.labels).toEqual(['South', 'North']);
    expect(result.values).toEqual([7, 2]);
  });

  it('does not query offices when there are no office ids', async () => {
    mockCasesPerOffice.mockResolvedValue([{ officeId: null, count: 4 }]);
    const ctx = makeCtx();
    const result = await casesPerOfficeChart(ctx);
    expect(ctx.prisma.office.findMany).not.toHaveBeenCalled();
    expect(result.labels).toEqual(['(none)']);
  });
});

describe('riskByOffice', () => {
  it('groups counts per office with resolved names', async () => {
    mockGroupByOfficeRisk.mockResolvedValue([
      { officeId: 'o1', riskLevelCt: 'high', count: 2 },
      { officeId: 'o1', riskLevelCt: 'low', count: 1 },
      { officeId: null, riskLevelCt: null, count: 5 },
    ]);
    const ctx = makeCtx();
    (ctx.prisma.office.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: 'o1', name: 'North' },
    ]);
    const result = await riskByOffice(ctx);
    const north = result.find((r) => r.officeId === 'o1');
    const none = result.find((r) => r.officeId === null);
    expect(north?.officeName).toBe('North');
    expect(north?.byLevel).toMatchObject({ high: 2, low: 1 });
    expect(none?.officeName).toBe('(none)');
    expect(none?.byLevel).toMatchObject({ not_assessed: 5 });
  });
});

describe('avgOutcomeImprovement — requireOutcomeRead path', () => {
  it('throws when outcome read denied', async () => {
    mockEnforce.mockResolvedValue(false);
    await expect(avgOutcomeImprovement(makeCtx())).rejects.toMatchObject({ code: 'analytics_read_denied' });
    expect(mockEnforce).toHaveBeenCalledWith(['admin'], 'outcome:*', 'read');
  });

  it('returns a dash KPI with blue tone when no deltas', async () => {
    mockMeasurementsForRollup.mockResolvedValue([]);
    const result = await avgOutcomeImprovement(makeCtx());
    expect(result.value).toBe('—');
    expect(result.tone).toBe('blue');
  });

  it('returns a positive signed KPI with green tone when improvement is positive', async () => {
    const base = {
      beneficiaryId: 'b1',
      indicatorId: 'i1',
      indicatorCode: 'IND_A',
      indicatorName: 'Indicator A',
      scaleId: 's1',
      scaleCode: 'PROF_1_5',
      scaleKind: 'ordinal' as const,
      valueCode: 'medium',
    };
    mockMeasurementsForRollup.mockResolvedValue([
      { ...base, valueNum: 2, measuredOn: new Date('2026-01-01') },
      { ...base, valueNum: 4, measuredOn: new Date('2026-03-01') },
    ]);
    const result = await avgOutcomeImprovement(makeCtx());
    expect(result.value).toBe('+2');
    expect(result.tone).toBe('green');
  });
});

describe('outcomeChangeByIndicator', () => {
  it('enforces outcome read and returns a bar chart', async () => {
    mockMeasurementsForRollup.mockResolvedValue([]);
    const result = await outcomeChangeByIndicator(makeCtx());
    expect(result.chartType).toBe('bar');
    expect(mockEnforce).toHaveBeenCalledWith(['admin'], 'outcome:*', 'read');
  });
});

describe('riskTrend', () => {
  it('defaults the indicator code and produces a line chart', async () => {
    mockMeasurementsForRollup.mockResolvedValue([]);
    const result = await riskTrend(makeCtx());
    expect(result.chartType).toBe('line');
    expect(mockMeasurementsForRollup).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ indicatorCode: 'overall_case_risk' }),
    );
  });
});

describe('monthlyStats', () => {
  it('builds the month window and returns a labelled DTO', async () => {
    mockMonthlyCounts.mockResolvedValue({
      newBeneficiaries: 4,
      enrollmentsStarted: 2,
      enrollmentsClosed: 1,
      formsApproved: 3,
      activityHours: 10,
    });
    const result = await monthlyStats(makeCtx(), { year: 2026, month: 3 });
    expect(result.month).toBe('2026-03');
    expect(result.newBeneficiaries).toBe(4);
    const [, opts] = mockMonthlyCounts.mock.calls[0] as [unknown, { start: Date; end: Date }];
    expect(opts.start.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(opts.end.toISOString()).toBe('2026-04-01T00:00:00.000Z');
  });
});

describe('recentTeamActivity', () => {
  it('uses an unscoped where for admins (undefined scope) and resolves actor names', async () => {
    mockResolveOfficeScope.mockResolvedValue(undefined); // admin
    const ctx = makeCtx();
    (ctx.prisma.unified_application_log.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        module: 'beneficiary',
        userId: 'actor-1',
        actionType: 'update',
        metadata: { target: 'Ana' },
        createdAt: new Date('2026-06-01T00:00:00Z'),
      },
    ]);
    (ctx.prisma.user.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: 'actor-1', firstName: 'Joe', lastName: 'Worker', email: 'joe@x.com' },
    ]);
    const result = await recentTeamActivity(ctx, 5);
    expect(ctx.prisma.unified_application_log.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
    expect(result[0]).toMatchObject({ actor: 'Joe Worker', target: 'Ana', action: 'update' });
  });

  it('scopes the where to the current user when not admin', async () => {
    mockResolveOfficeScope.mockResolvedValue(['o1']); // scoped
    const ctx = makeCtx();
    await recentTeamActivity(ctx);
    expect(ctx.prisma.unified_application_log.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1' } }),
    );
  });
});
