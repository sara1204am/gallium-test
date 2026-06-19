/**
 * Unit tests for analytics.service.ts — Casper sub-project E.
 *
 * Tests cover ONLY the pure exported helpers (no DB, no auth deps).
 * Service functions that call repos are tested via scope-passing assertions
 * using mocked repos and auth.
 *
 * Mocks:
 *  - @/server/prisma      → avoid real DB
 *  - @/server/redis       → avoid real Redis
 *  - @/server/prisma-replica
 *  - @/server/auth/acl    → enforce (controllable per test)
 *  - @/server/auth/office-scope → resolveOfficeScope (controllable)
 *  - @/server/repositories/beneficiary.repository
 *  - @/server/repositories/case-analytics.repository
 *  - @/server/repositories/outcome-analytics.repository
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Infrastructure mocks ──────────────────────────────────────────────────────

vi.mock('@/server/redis', () => ({ redis: { exists: vi.fn(), get: vi.fn(), set: vi.fn() } }));
vi.mock('@/server/prisma', () => ({ prisma: {} }));
vi.mock('@/server/prisma-replica', () => ({ prismaReplica: null }));

// ── ACL mock ──────────────────────────────────────────────────────────────────

const mockEnforce = vi.fn().mockResolvedValue(true);
vi.mock('@/server/auth/acl', () => ({ enforce: (...args: unknown[]) => mockEnforce(...args) }));

// ── Office-scope mock ─────────────────────────────────────────────────────────

const mockResolveOfficeScope = vi.fn().mockResolvedValue(undefined); // default = admin
vi.mock('@/server/auth/office-scope', () => ({
  resolveOfficeScope: (...args: unknown[]) => mockResolveOfficeScope(...args),
}));

// ── Repo mocks ─────────────────────────────────────────────────────────────────

const mockActiveCaseCount = vi.fn().mockResolvedValue(0);
const mockActiveEnrollmentBeneficiaryCount = vi.fn().mockResolvedValue(0);
const mockFormsPendingValidationCount = vi.fn().mockResolvedValue(0);
const mockFormsFinalizedThisWeek = vi.fn().mockResolvedValue(0);
const mockAvgDaysToFinalize = vi.fn().mockResolvedValue(null);
const mockGroupByRiskLevel = vi.fn().mockResolvedValue([]);
const mockGroupByOfficeRisk = vi.fn().mockResolvedValue([]);
const mockMeasurementsForRollup = vi.fn().mockResolvedValue([]);

vi.mock('@/server/repositories/beneficiary.repository', () => ({
  groupByRiskLevel: (...args: unknown[]) => mockGroupByRiskLevel(...args),
  groupByOfficeRisk: (...args: unknown[]) => mockGroupByOfficeRisk(...args),
  trendByDay: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/server/repositories/case-analytics.repository', () => ({
  caseStatusCounts: vi.fn().mockResolvedValue([]),
  activeCaseCount: (...args: unknown[]) => mockActiveCaseCount(...args),
  activeEnrollmentBeneficiaryCount: (...args: unknown[]) => mockActiveEnrollmentBeneficiaryCount(...args),
  formsPendingValidationCount: (...args: unknown[]) => mockFormsPendingValidationCount(...args),
  enrollmentsByService: vi.fn().mockResolvedValue([]),
  casesPerOffice: vi.fn().mockResolvedValue([]),
  formStatusBreakdown: vi.fn().mockResolvedValue([]),
  newIntakesByWeek: vi.fn().mockResolvedValue([]),
  formsFinalizedByWeek: vi.fn().mockResolvedValue([]),
  activityHoursByWeek: vi.fn().mockResolvedValue([]),
  formsFinalizedThisWeek: (...args: unknown[]) => mockFormsFinalizedThisWeek(...args),
  avgDaysToFinalize: (...args: unknown[]) => mockAvgDaysToFinalize(...args),
  caseloadSnapshotRows: vi.fn().mockResolvedValue([]),
  ageGenderRows: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/server/repositories/outcome-analytics.repository', () => ({
  measurementsForRollup: (...args: unknown[]) => mockMeasurementsForRollup(...args),
  engagementsByPathway: vi.fn().mockResolvedValue([]),
}));

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import {
  computeAvgImprovement,
  computeChangeByIndicator,
  computeIdleDays,
  computeRiskTrend,
  computeAgeGenderDistribution,
  quarterOf,
  weekLabel,
  zeroFillWeeks,
  zeroFillWeeklyHours,
  caseKpis,
  riskDistribution,
} from './analytics.service';
import type { MeasurementRollupRow } from '@/server/repositories/outcome-analytics.repository';
import type { AgeGenderRow } from '@/server/repositories/case-analytics.repository';
import type { RequestContext } from '@/server/http/context';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRow(overrides: Partial<MeasurementRollupRow> = {}): MeasurementRollupRow {
  return {
    beneficiaryId: 'b1',
    indicatorId: 'i1',
    indicatorCode: 'IND_A',
    indicatorName: 'Indicator A',
    scaleId: 's1',
    scaleCode: 'SCALE_ORD',
    scaleKind: 'ordinal',
    valueNum: 3,
    valueCode: 'medium',
    measuredOn: new Date('2026-01-15'),
    ...overrides,
  };
}

function makeCtx(): RequestContext {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prisma: {
      office: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as RequestContext['prisma'],
    prismaReplica: null,
    redis: {} as unknown as RequestContext['redis'],
    qc: {} as unknown as RequestContext['qc'],
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() } as unknown as RequestContext['logger'],
    user: { id: 'u1', email: 'admin@ga10.com', roles: ['admin'], officeIds: [] },
  };
}

// ── Tests: pure helpers ────────────────────────────────────────────────────────

describe('computeIdleDays', () => {
  it('returns null when lastDate is null', () => {
    expect(computeIdleDays(null, new Date())).toBeNull();
  });

  it('returns 0 for a same-day date', () => {
    const now = new Date('2026-06-19T12:00:00Z');
    const last = new Date('2026-06-19T10:00:00Z');
    expect(computeIdleDays(last, now)).toBe(0);
  });

  it('returns correct day count', () => {
    const now = new Date('2026-06-19T00:00:00Z');
    const last = new Date('2026-06-14T00:00:00Z');
    expect(computeIdleDays(last, now)).toBe(5);
  });

  it('does not return negative values', () => {
    const now = new Date('2026-06-10T00:00:00Z');
    const last = new Date('2026-06-19T00:00:00Z');
    expect(computeIdleDays(last, now)).toBe(0);
  });
});

describe('quarterOf', () => {
  it('returns Q1 for January', () => {
    expect(quarterOf(new Date('2026-01-15'))).toBe('2026-Q1');
  });
  it('returns Q2 for April', () => {
    expect(quarterOf(new Date('2026-04-01'))).toBe('2026-Q2');
  });
  it('returns Q3 for July', () => {
    expect(quarterOf(new Date('2026-07-31'))).toBe('2026-Q3');
  });
  it('returns Q4 for October', () => {
    expect(quarterOf(new Date('2026-10-01'))).toBe('2026-Q4');
  });
});

describe('weekLabel', () => {
  it('returns ISO week label', () => {
    // 2026-01-05 is a Monday in week 2 of 2026
    const label = weekLabel(new Date('2026-01-05'));
    expect(label).toMatch(/^\d{4}-W\d{2}$/);
  });

  it('formats week number with zero-padding', () => {
    const label = weekLabel(new Date('2026-01-05'));
    expect(label).toBe('2026-W02');
  });
});

describe('zeroFillWeeks', () => {
  it('returns `weeks` entries', () => {
    const { labels, values } = zeroFillWeeks([], 4);
    expect(labels).toHaveLength(4);
    expect(values).toHaveLength(4);
  });

  it('fills missing weeks with 0', () => {
    const { values } = zeroFillWeeks([], 4);
    expect(values.every((v) => v === 0)).toBe(true);
  });

  it('injects actual counts for matching weeks', () => {
    // Use last Monday as a known week
    const now = new Date();
    const dayOfWeek = now.getUTCDay();
    const daysBack = (dayOfWeek + 6) % 7; // days since last Monday
    const thisMonday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysBack));
    const row = { week: thisMonday, count: 42 };
    const { values } = zeroFillWeeks([row], 4);
    expect(values).toContain(42);
  });
});

describe('zeroFillWeeklyHours', () => {
  it('returns `weeks` entries', () => {
    const { labels, values } = zeroFillWeeklyHours([], 4);
    expect(labels).toHaveLength(4);
    expect(values).toHaveLength(4);
  });

  it('fills missing weeks with 0 hours', () => {
    const { values } = zeroFillWeeklyHours([], 4);
    expect(values.every((v) => v === 0)).toBe(true);
  });
});

describe('computeAvgImprovement', () => {
  it('returns null when no rows', () => {
    expect(computeAvgImprovement([], 'SCALE_ORD')).toBeNull();
  });

  it('ignores beneficiaries with only one reading', () => {
    const rows = [makeRow({ valueNum: 3 })];
    expect(computeAvgImprovement(rows, 'SCALE_ORD')).toBeNull();
  });

  it('computes mean delta across beneficiaries with ≥2 readings', () => {
    const rows = [
      // beneficiary b1: 2 readings → delta +2
      makeRow({ beneficiaryId: 'b1', valueNum: 2, measuredOn: new Date('2026-01-01') }),
      makeRow({ beneficiaryId: 'b1', valueNum: 4, measuredOn: new Date('2026-03-01') }),
      // beneficiary b2: 2 readings → delta +1
      makeRow({ beneficiaryId: 'b2', valueNum: 3, measuredOn: new Date('2026-01-01') }),
      makeRow({ beneficiaryId: 'b2', valueNum: 4, measuredOn: new Date('2026-03-01') }),
    ];
    // avg = (2 + 1) / 2 = 1.5
    expect(computeAvgImprovement(rows, 'SCALE_ORD')).toBe(1.5);
  });

  it('excludes non-ordinal scale rows', () => {
    const rows = [
      makeRow({ scaleKind: 'categorical', valueNum: 1, measuredOn: new Date('2026-01-01') }),
      makeRow({ scaleKind: 'categorical', valueNum: 4, measuredOn: new Date('2026-03-01') }),
    ];
    expect(computeAvgImprovement(rows, 'SCALE_ORD')).toBeNull();
  });

  it('excludes rows with null valueNum', () => {
    const rows = [
      makeRow({ valueNum: null, measuredOn: new Date('2026-01-01') }),
      makeRow({ valueNum: null, measuredOn: new Date('2026-03-01') }),
    ];
    expect(computeAvgImprovement(rows, 'SCALE_ORD')).toBeNull();
  });

  it('does not pool different scaleCodes', () => {
    const rows = [
      makeRow({ scaleCode: 'SCALE_ORD', valueNum: 2, measuredOn: new Date('2026-01-01') }),
      // Different scaleCode — should not match
      makeRow({ scaleCode: 'SCALE_OTHER', valueNum: 5, measuredOn: new Date('2026-03-01') }),
    ];
    // No ≥2 readings under SCALE_ORD for the same beneficiary
    expect(computeAvgImprovement(rows, 'SCALE_ORD')).toBeNull();
  });

  it('pools across all ordinal scales when no scaleCode given (regression: the KPI passed no real scaleCode)', () => {
    const rows = [
      // b1 on LIKERT: +2
      makeRow({ beneficiaryId: 'b1', scaleCode: 'LIKERT_1_5', valueNum: 2, measuredOn: new Date('2026-01-01') }),
      makeRow({ beneficiaryId: 'b1', scaleCode: 'LIKERT_1_5', valueNum: 4, measuredOn: new Date('2026-03-01') }),
      // b1 on PROF (same beneficiary, different scale → separate group): +1, NOT pooled with LIKERT
      makeRow({ beneficiaryId: 'b1', scaleCode: 'PROF_1_5', valueNum: 3, measuredOn: new Date('2026-01-01') }),
      makeRow({ beneficiaryId: 'b1', scaleCode: 'PROF_1_5', valueNum: 4, measuredOn: new Date('2026-03-01') }),
    ];
    // two groups (+2, +1) → mean 1.5; not null (the old sentinel 'ordinal' filtered everything out)
    expect(computeAvgImprovement(rows)).toBe(1.5);
  });
});

describe('computeChangeByIndicator', () => {
  it('returns empty array when no rows', () => {
    expect(computeChangeByIndicator([])).toEqual([]);
  });

  it('computes per-indicator avg and sorts descending', () => {
    const rows = [
      // IND_A: b1 delta +3
      makeRow({ beneficiaryId: 'b1', indicatorCode: 'IND_A', indicatorName: 'Indicator Alpha', indicatorId: 'iA', valueNum: 1, measuredOn: new Date('2026-01-01') }),
      makeRow({ beneficiaryId: 'b1', indicatorCode: 'IND_A', indicatorName: 'Indicator Alpha', indicatorId: 'iA', valueNum: 4, measuredOn: new Date('2026-03-01') }),
      // IND_B: b1 delta +1
      makeRow({ beneficiaryId: 'b1', indicatorCode: 'IND_B', indicatorName: 'Indicator Beta', indicatorId: 'iB', scaleId: 's2', valueNum: 2, measuredOn: new Date('2026-01-01') }),
      makeRow({ beneficiaryId: 'b1', indicatorCode: 'IND_B', indicatorName: 'Indicator Beta', indicatorId: 'iB', scaleId: 's2', valueNum: 3, measuredOn: new Date('2026-03-01') }),
    ];
    const result = computeChangeByIndicator(rows);
    expect(result[0]?.indicatorCode).toBe('IND_A');
    expect(result[0]?.indicatorName).toBe('Indicator Alpha');
    expect(result[0]?.avgDelta).toBe(3);
    expect(result[1]?.indicatorCode).toBe('IND_B');
    expect(result[1]?.indicatorName).toBe('Indicator Beta');
    expect(result[1]?.avgDelta).toBe(1);
  });

  it('excludes non-ordinal rows', () => {
    const rows = [
      makeRow({ scaleKind: 'categorical', valueNum: 1, measuredOn: new Date('2026-01-01') }),
      makeRow({ scaleKind: 'categorical', valueNum: 5, measuredOn: new Date('2026-03-01') }),
    ];
    expect(computeChangeByIndicator(rows)).toEqual([]);
  });
});

describe('computeRiskTrend', () => {
  it('returns empty array when no rows', () => {
    expect(computeRiskTrend([])).toEqual([]);
  });

  it('computes % high+critical correctly', () => {
    const rows = [
      makeRow({ beneficiaryId: 'b1', valueCode: 'high', measuredOn: new Date('2026-01-15') }),
      makeRow({ beneficiaryId: 'b2', valueCode: 'critical', measuredOn: new Date('2026-01-20') }),
      makeRow({ beneficiaryId: 'b3', valueCode: 'low', measuredOn: new Date('2026-01-10') }),
      makeRow({ beneficiaryId: 'b4', valueCode: 'medium', measuredOn: new Date('2026-01-18') }),
    ];
    const result = computeRiskTrend(rows);
    // All in Q1 2026: 2/4 = 50%
    expect(result).toHaveLength(1);
    expect(result[0]?.quarter).toBe('2026-Q1');
    expect(result[0]?.pctHighOrCritical).toBe(50);
  });

  it('uses latest reading per beneficiary per quarter', () => {
    const rows = [
      // b1 has two readings in Q1 — latest is 'low', NOT 'high'
      makeRow({ beneficiaryId: 'b1', valueCode: 'high', measuredOn: new Date('2026-01-01') }),
      makeRow({ beneficiaryId: 'b1', valueCode: 'low', measuredOn: new Date('2026-02-01') }),
    ];
    const result = computeRiskTrend(rows);
    expect(result[0]?.pctHighOrCritical).toBe(0);
  });
});

describe('computeAgeGenderDistribution', () => {
  it('returns empty array for empty input', () => {
    expect(computeAgeGenderDistribution([])).toEqual([]);
  });

  it('groups into ageGroup × genderCt buckets', () => {
    const rows: AgeGenderRow[] = [
      { beneficiaryId: 'b1', birthDate: new Date('2010-01-01'), genderCt: 'M' }, // ~16 → 12-17
      { beneficiaryId: 'b2', birthDate: new Date('2010-06-01'), genderCt: 'F' }, // ~16 → 12-17
      { beneficiaryId: 'b3', birthDate: new Date('2010-01-01'), genderCt: 'M' }, // ~16 → 12-17
    ];
    const result = computeAgeGenderDistribution(rows);
    const mRow = result.find((r) => r.ageGroup === '12-17' && r.genderCt === 'M');
    const fRow = result.find((r) => r.ageGroup === '12-17' && r.genderCt === 'F');
    expect(mRow?.count).toBe(2);
    expect(fRow?.count).toBe(1);
  });

  it('handles null birthDate as (unknown)', () => {
    const rows: AgeGenderRow[] = [
      { beneficiaryId: 'b1', birthDate: null, genderCt: 'M' },
    ];
    const result = computeAgeGenderDistribution(rows);
    expect(result[0]?.ageGroup).toBe('(unknown)');
  });
});

// ── Tests: service scope-passing ───────────────────────────────────────────────

describe('caseKpis — passes resolved scope to repos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnforce.mockResolvedValue(true);
    mockActiveCaseCount.mockResolvedValue(5);
    mockActiveEnrollmentBeneficiaryCount.mockResolvedValue(3);
    mockFormsPendingValidationCount.mockResolvedValue(2);
    mockFormsFinalizedThisWeek.mockResolvedValue(1);
    mockAvgDaysToFinalize.mockResolvedValue(7.5);
  });

  it('passes undefined scope (admin) to activeCaseCount', async () => {
    mockResolveOfficeScope.mockResolvedValue(undefined);
    const ctx = makeCtx();
    await caseKpis(ctx);
    expect(mockActiveCaseCount).toHaveBeenCalledWith(ctx.prisma, { officeIds: undefined });
  });

  it('passes office allowlist (scoped user) to activeCaseCount', async () => {
    const officeIds = ['office-1', 'office-2'];
    mockResolveOfficeScope.mockResolvedValue(officeIds);
    const ctx = makeCtx();
    await caseKpis(ctx);
    expect(mockActiveCaseCount).toHaveBeenCalledWith(ctx.prisma, { officeIds });
  });

  it('returns correct shape', async () => {
    mockResolveOfficeScope.mockResolvedValue(undefined);
    const ctx = makeCtx();
    const result = await caseKpis(ctx);
    expect(result).toMatchObject({
      activeCases: 5,
      activeEnrollments: 3,
      formsPendingValidation: 2,
      formsFinalizedThisWeek: 1,
      avgDaysToFinalize: 7.5,
    });
  });
});

describe('caseKpis — enforce gating', () => {
  it('throws ForbiddenError when enforce returns false', async () => {
    mockEnforce.mockResolvedValue(false);
    const ctx = makeCtx();
    await expect(caseKpis(ctx)).rejects.toMatchObject({ code: 'analytics_read_denied' });
  });

  it('throws ForbiddenError when user is missing', async () => {
    const ctx = makeCtx();
    ctx.user = undefined;
    await expect(caseKpis(ctx)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('riskDistribution — passes scope to groupByRiskLevel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEnforce.mockResolvedValue(true);
    mockGroupByRiskLevel.mockResolvedValue([
      { riskLevelCt: 'high', count: 10 },
      { riskLevelCt: 'low', count: 5 },
    ]);
  });

  it('passes resolved scope to the repo', async () => {
    const officeIds = ['office-A'];
    mockResolveOfficeScope.mockResolvedValue(officeIds);
    const ctx = makeCtx();
    const result = await riskDistribution(ctx);
    expect(mockGroupByRiskLevel).toHaveBeenCalledWith(ctx.prisma, { officeIds });
    expect(result.chartType).toBe('pie');
    // Labels are now mapped to friendly names (Finding 4)
    expect(result.labels).toContain('High');
  });
});
