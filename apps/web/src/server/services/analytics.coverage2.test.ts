/**
 * Second coverage file for analytics.service.ts. The existing
 * `analytics.service.test.ts`, `analytics.coverage.test.ts`, and
 * `analytics.service.coverage.test.ts` cover the pure helpers plus
 * caseKpis / riskDistribution / casesByStatus / casesPerOfficeChart /
 * riskByOffice / avgOutcomeImprovement / outcomeChangeByIndicator /
 * riskTrend(default) / monthlyStats / recentTeamActivity / formStatusBreakdownChart.
 *
 * This file fills the remaining untested EXPORTED service functions:
 *  - enrollmentsByServiceChart
 *  - newIntakesTrend / formsFinalizedTrend / activityHoursTrend (zero-fill wiring)
 *  - engagementsByPathwayChart
 *  - outcomeProgression (latest-ordinal-per-benef-per-quarter aggregation)
 *  - caseloadSnapshot (idleDays + office/center name resolution)
 *  - ageGenderDistribution
 *  - riskTrend with an explicit indicatorCode
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/redis', () => ({ redis: { exists: vi.fn(), get: vi.fn(), set: vi.fn() } }));
vi.mock('@/server/prisma', () => ({ prisma: {} }));
vi.mock('@/server/prisma-replica', () => ({ prismaReplica: null }));

const mockEnforce = vi.fn().mockResolvedValue(true);
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => mockEnforce(...a) }));

const mockResolveOfficeScope = vi.fn().mockResolvedValue(undefined);
vi.mock('@/server/auth/office-scope', () => ({
  resolveOfficeScope: (...a: unknown[]) => mockResolveOfficeScope(...a),
}));

const mockEnrollmentsByService = vi.fn().mockResolvedValue([]);
const mockNewIntakesByWeek = vi.fn().mockResolvedValue([]);
const mockFormsFinalizedByWeek = vi.fn().mockResolvedValue([]);
const mockActivityHoursByWeek = vi.fn().mockResolvedValue([]);
const mockCaseloadSnapshotRows = vi.fn().mockResolvedValue([]);
const mockAgeGenderRows = vi.fn().mockResolvedValue([]);
const mockMeasurementsForRollup = vi.fn().mockResolvedValue([]);
const mockEngagementsByPathway = vi.fn().mockResolvedValue([]);

vi.mock('@/server/repositories/beneficiary.repository', () => ({
  groupByRiskLevel: vi.fn().mockResolvedValue([]),
  groupByOfficeRisk: vi.fn().mockResolvedValue([]),
  trendByDay: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/server/repositories/case-analytics.repository', () => ({
  caseStatusCounts: vi.fn().mockResolvedValue([]),
  activeCaseCount: vi.fn().mockResolvedValue(0),
  activeEnrollmentBeneficiaryCount: vi.fn().mockResolvedValue(0),
  formsPendingValidationCount: vi.fn().mockResolvedValue(0),
  enrollmentsByService: (...a: unknown[]) => mockEnrollmentsByService(...a),
  casesPerOffice: vi.fn().mockResolvedValue([]),
  formStatusBreakdown: vi.fn().mockResolvedValue([]),
  newIntakesByWeek: (...a: unknown[]) => mockNewIntakesByWeek(...a),
  formsFinalizedByWeek: (...a: unknown[]) => mockFormsFinalizedByWeek(...a),
  activityHoursByWeek: (...a: unknown[]) => mockActivityHoursByWeek(...a),
  formsFinalizedThisWeek: vi.fn().mockResolvedValue(0),
  avgDaysToFinalize: vi.fn().mockResolvedValue(null),
  caseloadSnapshotRows: (...a: unknown[]) => mockCaseloadSnapshotRows(...a),
  ageGenderRows: (...a: unknown[]) => mockAgeGenderRows(...a),
  monthlyCounts: vi.fn().mockResolvedValue({}),
}));
vi.mock('@/server/repositories/outcome-analytics.repository', () => ({
  measurementsForRollup: (...a: unknown[]) => mockMeasurementsForRollup(...a),
  engagementsByPathway: (...a: unknown[]) => mockEngagementsByPathway(...a),
}));

import {
  enrollmentsByServiceChart,
  newIntakesTrend,
  formsFinalizedTrend,
  activityHoursTrend,
  engagementsByPathwayChart,
  outcomeProgression,
  caseloadSnapshot,
  ageGenderDistribution,
  riskTrend,
} from './analytics.service';
import type { RequestContext } from '@/server/http/context';

function makeCtx(): RequestContext {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prisma: {
      office: { findMany: vi.fn().mockResolvedValue([]) },
      center: { findMany: vi.fn().mockResolvedValue([]) },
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

describe('enrollmentsByServiceChart', () => {
  it('maps service names/counts into a bar chart', async () => {
    mockEnrollmentsByService.mockResolvedValue([
      { serviceName: 'Housing', count: 4 },
      { serviceName: 'Food', count: 2 },
    ]);
    const res = await enrollmentsByServiceChart(makeCtx());
    expect(res).toMatchObject({ labels: ['Housing', 'Food'], values: [4, 2], chartType: 'bar' });
  });

  it('denies when case read is denied', async () => {
    mockEnforce.mockResolvedValue(false);
    await expect(enrollmentsByServiceChart(makeCtx())).rejects.toMatchObject({ code: 'analytics_read_denied' });
  });
});

describe('weekly trend charts zero-fill to `weeks` entries', () => {
  it('newIntakesTrend returns a line chart with N labels', async () => {
    mockNewIntakesByWeek.mockResolvedValue([]);
    const res = await newIntakesTrend(makeCtx(), 6);
    expect(res.chartType).toBe('line');
    expect(res.labels).toHaveLength(6);
    expect(res.values.every((v) => v === 0)).toBe(true);
    expect(mockNewIntakesByWeek).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ weeks: 6 }));
  });

  it('formsFinalizedTrend defaults to 12 weeks', async () => {
    const res = await formsFinalizedTrend(makeCtx());
    expect(res.chartType).toBe('line');
    expect(res.labels).toHaveLength(12);
  });

  it('activityHoursTrend uses the weekly-hours zero-fill', async () => {
    mockActivityHoursByWeek.mockResolvedValue([]);
    const res = await activityHoursTrend(makeCtx(), 4);
    expect(res.chartType).toBe('line');
    expect(res.labels).toHaveLength(4);
  });
});

describe('engagementsByPathwayChart', () => {
  it('enforces outcome read and maps pathway counts to a bar chart', async () => {
    mockEngagementsByPathway.mockResolvedValue([{ pathwayName: 'Mentoring', count: 9 }]);
    const res = await engagementsByPathwayChart(makeCtx());
    expect(res).toMatchObject({ labels: ['Mentoring'], values: [9], chartType: 'bar' });
    expect(mockEnforce).toHaveBeenCalledWith(['admin'], 'outcome:*', 'read');
  });
});

describe('outcomeProgression', () => {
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

  it('averages the latest ordinal reading per beneficiary per quarter', async () => {
    mockMeasurementsForRollup.mockResolvedValue([
      // b1 Q1: two readings → latest (March, 4) wins
      { ...base, valueNum: 2, measuredOn: new Date('2026-01-15') },
      { ...base, valueNum: 4, measuredOn: new Date('2026-03-01') },
      // b2 Q1: 2
      { ...base, beneficiaryId: 'b2', valueNum: 2, measuredOn: new Date('2026-02-01') },
    ]);
    const res = await outcomeProgression(makeCtx(), 'i1');
    expect(res.chartType).toBe('line');
    expect(res.labels).toEqual(['2026-Q1']);
    // (4 + 2) / 2 = 3
    expect(res.values).toEqual([3]);
  });

  it('skips non-ordinal / null-valueNum rows, yielding an empty series', async () => {
    mockMeasurementsForRollup.mockResolvedValue([
      { ...base, scaleKind: 'categorical', valueNum: 3, measuredOn: new Date('2026-01-01') },
      { ...base, valueNum: null, measuredOn: new Date('2026-02-01') },
    ]);
    const res = await outcomeProgression(makeCtx(), 'i1');
    expect(res.labels).toEqual([]);
    expect(res.values).toEqual([]);
  });
});

describe('caseloadSnapshot', () => {
  it('computes idleDays and resolves office + center names', async () => {
    mockCaseloadSnapshotRows.mockResolvedValue([
      {
        beneficiaryId: 'b1',
        officeId: 'o1',
        centerId: 'c1',
        lastActivityDate: new Date(Date.now() - 3 * 86400000),
      },
    ]);
    const ctx = makeCtx();
    (ctx.prisma.office.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 'o1', name: 'North' }]);
    (ctx.prisma.center.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: 'c1', name: 'Downtown' }]);

    const res = await caseloadSnapshot(ctx);
    expect(res[0]).toMatchObject({ officeName: 'North', centerName: 'Downtown', idleDays: 3 });
  });

  it('returns null names / idleDays when ids and lastActivityDate are absent', async () => {
    mockCaseloadSnapshotRows.mockResolvedValue([
      { beneficiaryId: 'b1', officeId: null, centerId: null, lastActivityDate: null },
    ]);
    const ctx = makeCtx();
    const res = await caseloadSnapshot(ctx);
    expect(ctx.prisma.office.findMany).not.toHaveBeenCalled();
    expect(ctx.prisma.center.findMany).not.toHaveBeenCalled();
    expect(res[0]).toMatchObject({ officeName: null, centerName: null, idleDays: null });
  });
});

describe('ageGenderDistribution', () => {
  it('enforces case read and groups rows into age × gender buckets', async () => {
    mockAgeGenderRows.mockResolvedValue([
      { beneficiaryId: 'b1', birthDate: new Date('2010-01-01'), genderCt: 'M' },
      { beneficiaryId: 'b2', birthDate: new Date('2010-06-01'), genderCt: 'M' },
    ]);
    const res = await ageGenderDistribution(makeCtx());
    const m = res.find((r) => r.genderCt === 'M' && r.ageGroup === '12-17');
    expect(m?.count).toBe(2);
    expect(mockEnforce).toHaveBeenCalledWith(['admin'], 'beneficiary:*', 'read');
  });
});

describe('riskTrend with an explicit indicatorCode', () => {
  it('forwards the supplied indicatorCode to the repo', async () => {
    mockMeasurementsForRollup.mockResolvedValue([]);
    const res = await riskTrend(makeCtx(), { indicatorCode: 'custom_risk' });
    expect(res.chartType).toBe('line');
    expect(mockMeasurementsForRollup).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ indicatorCode: 'custom_risk' }),
    );
  });
});
