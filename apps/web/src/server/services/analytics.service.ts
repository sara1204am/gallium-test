// Analytics service — Casper sub-project E.
//
// One exported function per metric consumed by widgets (E2) and Insights
// reports (E3). Each function:
//   1. Resolves office scope via resolveOfficeScope.
//   2. Enforces read permission via enforce.
//   3. Calls repo helpers.
//   4. Returns a strongly-typed DTO.
//
// Pure helper functions are exported for unit testing (no DB/auth deps).
//
// DTO shapes consumed by E2/E3:
//   KpiData     — { value: number|string, label: string, tone, icon, trend?, drill? }
//   ChartData   — { labels: string[], values: number[], chartType }
//   row arrays  — typed domain rows (see exports below)

import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import {
  groupByRiskLevel,
  groupByOfficeRisk,
  trendByDay,
} from '../repositories/beneficiary.repository';
import {
  caseStatusCounts,
  activeCaseCount,
  activeEnrollmentBeneficiaryCount,
  formsPendingValidationCount,
  enrollmentsByService,
  casesPerOffice,
  formStatusBreakdown,
  newIntakesByWeek,
  formsFinalizedByWeek,
  activityHoursByWeek,
  formsFinalizedThisWeek,
  avgDaysToFinalize,
  caseloadSnapshotRows,
  ageGenderRows,
  monthlyCounts,
  type CaseloadSnapshotRow,
  type AgeGenderRow,
} from '../repositories/case-analytics.repository';
import {
  measurementsForRollup,
  engagementsByPathway,
  type MeasurementRollupRow,
} from '../repositories/outcome-analytics.repository';
import type { ChartData, KpiData } from '@ga10/shared';

// Wellbeing/outcome ordinal scales used for "improvement" / "change" metrics.
// RISK_LEVEL is ordinal too but is EXCLUDED here: lower = better (inverted
// polarity) and risk is not an outcome-improvement — it has its own widgets
// (risk distribution / trend / by-office).
const OUTCOME_SCALE_CODES = ['PROF_1_5', 'LIKERT_1_5'] as const;

// ── Auth helpers ──────────────────────────────────────────────────────────────

async function requireCaseRead(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (!(await enforce(ctx.user.roles, 'beneficiary:*', 'read')))
    throw new ForbiddenError('analytics_read_denied');
}

async function requireOutcomeRead(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (!(await enforce(ctx.user.roles, 'outcome:*', 'read')))
    throw new ForbiddenError('analytics_read_denied');
}

// ── Pure helpers (exported for unit tests) ────────────────────────────────────

/**
 * Bucket a list of `{ date: Date }` items into ISO-week strings (`YYYY-WNN`).
 * Returns a map of week label → array of items.
 */
export function bucketByWeek<T extends { measuredOn: Date }>(
  rows: T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const label = weekLabel(r.measuredOn);
    const bucket = map.get(label);
    if (bucket) {
      bucket.push(r);
    } else {
      map.set(label, [r]);
    }
  }
  return map;
}

/** Format a Date as an ISO year-week label: `YYYY-WNN`. */
export function weekLabel(date: Date): string {
  // ISO week: week 1 = week containing the first Thursday of the year.
  // Always use UTC accessors so that dates from raw SQL (UTC midnight) and
  // dates created with new Date('YYYY-MM-DD') (UTC midnight in ISO strings)
  // are handled consistently regardless of the server's local timezone.
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7; // Mon=1 … Sun=7
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Return the calendar quarter label for a date: `YYYY-QN`. */
export function quarterOf(date: Date): string {
  // Use UTC month to avoid timezone surprises when dates come from raw SQL
  const q = Math.floor(date.getUTCMonth() / 3) + 1;
  return `${date.getUTCFullYear()}-Q${q}`;
}

/**
 * Zero-fill a weekly series so every week in the last `weeks` weeks appears.
 * Accepts sparse `{ week: Date; count: number }` rows from raw SQL.
 */
export function zeroFillWeeks(
  rows: Array<{ week: Date; count: number }>,
  weeks: number,
): { labels: string[]; values: number[] } {
  const byWeek = new Map<string, number>();
  for (const r of rows) byWeek.set(weekLabel(r.week), r.count);
  const labels: string[] = [];
  const values: number[] = [];
  // Walk backwards `weeks` weeks from today.
  const now = Date.now();
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(now - i * 7 * 24 * 60 * 60 * 1000);
    const lbl = weekLabel(d);
    if (!labels.includes(lbl)) {
      labels.push(lbl);
      values.push(byWeek.get(lbl) ?? 0);
    }
  }
  return { labels, values };
}

/**
 * Same as `zeroFillWeeks` but for hours (numeric Decimal → number rows).
 */
export function zeroFillWeeklyHours(
  rows: Array<{ week: Date; hours: number }>,
  weeks: number,
): { labels: string[]; values: number[] } {
  const byWeek = new Map<string, number>();
  for (const r of rows) byWeek.set(weekLabel(r.week), r.hours);
  const labels: string[] = [];
  const values: number[] = [];
  const now = Date.now();
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(now - i * 7 * 24 * 60 * 60 * 1000);
    const lbl = weekLabel(d);
    if (!labels.includes(lbl)) {
      labels.push(lbl);
      values.push(byWeek.get(lbl) ?? 0);
    }
  }
  return { labels, values };
}

/**
 * Compute idle days from `lastActivityDate` to `now`.
 * Returns null when no activity has been recorded.
 */
export function computeIdleDays(lastDate: Date | null, now: Date): number | null {
  if (!lastDate) return null;
  const ms = now.getTime() - lastDate.getTime();
  return Math.max(0, Math.floor(ms / 86400000));
}

/**
 * Compute average outcome improvement across beneficiaries for a given
 * scaleCode. Only ordinal scales (kind='ordinal') are valid for numeric
 * deltas. Beneficiaries with fewer than 2 readings are ignored.
 *
 * Returns null when no valid delta can be computed.
 */
export function computeAvgImprovement(
  rows: MeasurementRollupRow[],
  scaleCode?: string,
): number | null {
  // Ordinal scales only (deltas are meaningless on categorical/count scales).
  // When a scaleCode is given, restrict to it; otherwise pool across all
  // ordinal scales — but NEVER pool different scales of the same indicator
  // (the group key includes scaleCode below).
  const ordinalRows = rows.filter(
    (r) =>
      r.scaleKind === 'ordinal' &&
      r.valueNum != null &&
      (scaleCode == null || r.scaleCode === scaleCode),
  );

  // Group by beneficiaryId+indicatorId+scaleCode — latest and earliest reading.
  type Entry = { earliest: MeasurementRollupRow; latest: MeasurementRollupRow };
  const groups = new Map<string, Entry>();
  for (const r of ordinalRows) {
    const key = `${r.beneficiaryId}::${r.indicatorId}::${r.scaleCode}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { earliest: r, latest: r });
    } else {
      if (r.measuredOn < existing.earliest.measuredOn) existing.earliest = r;
      if (r.measuredOn > existing.latest.measuredOn) existing.latest = r;
    }
  }

  const deltas: number[] = [];
  for (const { earliest, latest } of groups.values()) {
    if (earliest === latest) continue; // only one reading — skip
    if (earliest.valueNum == null || latest.valueNum == null) continue;
    deltas.push(latest.valueNum - earliest.valueNum);
  }

  if (deltas.length === 0) return null;
  const sum = deltas.reduce((a, b) => a + b, 0);
  return Math.round((sum / deltas.length) * 100) / 100;
}

/**
 * Compute per-indicator average improvement for all indicators in the row set.
 * Returns rows sorted by avg improvement descending.
 * Non-ordinal scales are excluded.
 */
export function computeChangeByIndicator(
  rows: MeasurementRollupRow[],
): Array<{ indicatorCode: string; indicatorName: string; avgDelta: number }> {
  const ordinalRows = rows.filter(
    (r) => r.scaleKind === 'ordinal' && r.valueNum != null,
  );

  type Entry = { earliest: MeasurementRollupRow; latest: MeasurementRollupRow };
  // Key: beneficiaryId::indicatorId::scaleId
  const groups = new Map<string, Entry>();
  for (const r of ordinalRows) {
    const key = `${r.beneficiaryId}::${r.indicatorId}::${r.scaleId}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { earliest: r, latest: r });
    } else {
      if (r.measuredOn < existing.earliest.measuredOn) existing.earliest = r;
      if (r.measuredOn > existing.latest.measuredOn) existing.latest = r;
    }
  }

  const deltasByIndicator = new Map<string, { deltas: number[]; name: string }>();
  for (const { earliest, latest } of groups.values()) {
    if (earliest === latest) continue;
    if (earliest.valueNum == null || latest.valueNum == null) continue;
    const code = earliest.indicatorCode;
    const delta = latest.valueNum - earliest.valueNum;
    const existing = deltasByIndicator.get(code);
    if (existing) {
      existing.deltas.push(delta);
    } else {
      deltasByIndicator.set(code, { deltas: [delta], name: earliest.indicatorName });
    }
  }

  const result: Array<{ indicatorCode: string; indicatorName: string; avgDelta: number }> = [];
  for (const [indicatorCode, { deltas, name }] of deltasByIndicator) {
    const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
    result.push({ indicatorCode, indicatorName: name, avgDelta: Math.round(avg * 100) / 100 });
  }
  return result.sort((a, b) => b.avgDelta - a.avgDelta);
}

/**
 * Compute quarterly % of beneficiaries with riskLevelCt in {high, critical}
 * from measurement rows (uses measuredOn date for quarter bucketing).
 * Returns sparse quarters; the caller zero-fills if needed.
 */
export function computeRiskTrend(
  rows: MeasurementRollupRow[],
): Array<{ quarter: string; pctHighOrCritical: number }> {
  // Group by beneficiaryId+quarter → latest reading per (beneficiary, quarter)
  const latest = new Map<string, { row: MeasurementRollupRow; quarter: string }>();
  for (const r of rows) {
    const quarter = quarterOf(r.measuredOn);
    const key = `${r.beneficiaryId}|${quarter}`;
    const prev = latest.get(key);
    if (!prev || r.measuredOn > prev.row.measuredOn) latest.set(key, { row: r, quarter });
  }

  // Aggregate by quarter
  const byQuarter = new Map<string, { high: number; total: number }>();
  for (const { row: r, quarter } of latest.values()) {
    const entry = byQuarter.get(quarter) ?? { high: 0, total: 0 };
    entry.total += 1;
    if (r.valueCode === 'high' || r.valueCode === 'critical') entry.high += 1;
    byQuarter.set(quarter, entry);
  }

  return Array.from(byQuarter.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([quarter, { high, total }]) => ({
      quarter,
      pctHighOrCritical: total > 0 ? Math.round((high / total) * 1000) / 10 : 0,
    }));
}

// ── Case KPIs ─────────────────────────────────────────────────────────────────

export interface CaseKpisDto {
  activeCases: number;
  activeEnrollments: number;
  formsPendingValidation: number;
  formsFinalizedThisWeek: number;
  avgDaysToFinalize: number | null;
}

export async function caseKpis(ctx: RequestContext): Promise<CaseKpisDto> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const [activeCases, activeEnrollments, formsPending, finalizedWeek, avgDays] = await Promise.all([
    activeCaseCount(ctx.prisma, { officeIds: scope }),
    activeEnrollmentBeneficiaryCount(ctx.prisma, { officeIds: scope }),
    formsPendingValidationCount(ctx.prisma, { officeIds: scope }),
    formsFinalizedThisWeek(ctx.prisma, { officeIds: scope }),
    avgDaysToFinalize(ctx.prisma, { officeIds: scope }),
  ]);
  return { activeCases, activeEnrollments, formsPendingValidation: formsPending, formsFinalizedThisWeek: finalizedWeek, avgDaysToFinalize: avgDays };
}

// ── Case by status chart ──────────────────────────────────────────────────────

export async function casesByStatus(ctx: RequestContext): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await caseStatusCounts(ctx.prisma, { officeIds: scope });
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return {
    labels: sorted.map((r) => r.caseStatus ?? '(none)'),
    values: sorted.map((r) => r.count),
    chartType: 'pie',
  };
}

// ── Enrollments by service chart ──────────────────────────────────────────────

export async function enrollmentsByServiceChart(ctx: RequestContext): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await enrollmentsByService(ctx.prisma, { officeIds: scope });
  return {
    labels: rows.map((r) => r.serviceName),
    values: rows.map((r) => r.count),
    chartType: 'bar',
  };
}

// ── Cases per office chart ────────────────────────────────────────────────────

export async function casesPerOfficeChart(ctx: RequestContext): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await casesPerOffice(ctx.prisma, { officeIds: scope });
  // Resolve office names
  const ids = rows.map((r) => r.officeId).filter((v): v is string => v != null);
  const offices = ids.length
    ? await ctx.prisma.office.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const nameById = new Map(offices.map((o) => [o.id, o.name ?? o.id]));
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return {
    labels: sorted.map((r) => (r.officeId ? (nameById.get(r.officeId) ?? r.officeId) : '(none)')),
    values: sorted.map((r) => r.count),
    chartType: 'bar',
  };
}

// ── Form status breakdown chart ───────────────────────────────────────────────

const FORM_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
};

export async function formStatusBreakdownChart(ctx: RequestContext): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await formStatusBreakdown(ctx.prisma, { officeIds: scope });
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return {
    labels: sorted.map((r) =>
      r.formStatus != null ? (FORM_STATUS_LABELS[r.formStatus] ?? 'Not started') : 'Not started',
    ),
    values: sorted.map((r) => r.count),
    chartType: 'pie',
  };
}

// ── New-intakes trend (line chart) ────────────────────────────────────────────

export async function newIntakesTrend(ctx: RequestContext, weeks = 12): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await newIntakesByWeek(ctx.prisma, { officeIds: scope, weeks });
  const { labels, values } = zeroFillWeeks(rows, weeks);
  return { labels, values, chartType: 'line' };
}

// ── Forms-finalized trend (line chart) ────────────────────────────────────────

export async function formsFinalizedTrend(ctx: RequestContext, weeks = 12): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await formsFinalizedByWeek(ctx.prisma, { officeIds: scope, weeks });
  const { labels, values } = zeroFillWeeks(rows, weeks);
  return { labels, values, chartType: 'line' };
}

// ── Activity hours trend (line chart) ─────────────────────────────────────────

export async function activityHoursTrend(ctx: RequestContext, weeks = 12): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await activityHoursByWeek(ctx.prisma, { officeIds: scope, weeks });
  const { labels, values } = zeroFillWeeklyHours(rows, weeks);
  return { labels, values, chartType: 'line' };
}

// ── Risk distribution (pie chart) ─────────────────────────────────────────────

const RISK_LEVEL_LABELS: Record<string, string> = {
  not_assessed: 'Not assessed',
  none: 'None',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export async function riskDistribution(ctx: RequestContext): Promise<ChartData> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await groupByRiskLevel(ctx.prisma, { officeIds: scope });
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return {
    // null risk = no assessment yet; map to 'Not assessed'.
    labels: sorted.map((r) => {
      const code = r.riskLevelCt ?? 'not_assessed';
      return RISK_LEVEL_LABELS[code] ?? code;
    }),
    values: sorted.map((r) => r.count),
    chartType: 'pie',
  };
}

// ── Risk by office (bar chart) ────────────────────────────────────────────────

export interface RiskByOfficeDto {
  officeId: string | null;
  officeName: string;
  byLevel: Record<string, number>;
}

export async function riskByOffice(ctx: RequestContext): Promise<RiskByOfficeDto[]> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await groupByOfficeRisk(ctx.prisma, { officeIds: scope });

  // Resolve office names
  const ids = [...new Set(rows.map((r) => r.officeId).filter((v): v is string => v != null))];
  const offices = ids.length
    ? await ctx.prisma.office.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    : [];
  const nameById = new Map(offices.map((o) => [o.id, o.name ?? o.id]));

  const grouped = new Map<string | null, Record<string, number>>();
  for (const r of rows) {
    const key = r.officeId ?? null;
    const entry = grouped.get(key) ?? {};
    entry[r.riskLevelCt ?? 'not_assessed'] = (entry[r.riskLevelCt ?? 'not_assessed'] ?? 0) + r.count;
    grouped.set(key, entry);
  }

  return Array.from(grouped.entries()).map(([officeId, byLevel]) => ({
    officeId,
    officeName: officeId ? (nameById.get(officeId) ?? officeId) : '(none)',
    byLevel,
  }));
}

// ── Risk trend (quarterly % high+critical from measurements) ─────────────────

export async function riskTrend(
  ctx: RequestContext,
  opts: { indicatorCode?: string } = {},
): Promise<ChartData> {
  await requireOutcomeRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'outcome:*');
  const rows = await measurementsForRollup(ctx.prisma, {
    officeIds: scope,
    indicatorCode: opts.indicatorCode ?? 'overall_case_risk',
  });
  const points = computeRiskTrend(rows);
  return {
    labels: points.map((p) => p.quarter),
    values: points.map((p) => p.pctHighOrCritical),
    chartType: 'line',
  };
}

// ── Avg outcome improvement (KPI) ─────────────────────────────────────────────

export async function avgOutcomeImprovement(
  ctx: RequestContext,
  opts: { scaleCode?: string; indicatorCode?: string } = {},
): Promise<KpiData> {
  await requireOutcomeRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'outcome:*');
  const rows = await measurementsForRollup(ctx.prisma, {
    officeIds: scope,
    scaleCodes: [...OUTCOME_SCALE_CODES],
    ...(opts.indicatorCode ? { indicatorCode: opts.indicatorCode } : {}),
  });
  // No scaleCode → pool across all ordinal scales (still grouped per scale).
  const avg = computeAvgImprovement(rows, opts.scaleCode);
  const value = avg != null ? avg : 0;
  return {
    value: avg != null ? `${value > 0 ? '+' : ''}${value}` : '—',
    label: 'avg. improvement',
    tone: avg != null && avg > 0 ? 'green' : avg != null && avg < 0 ? 'red' : 'blue',
    icon: 'pi-chart-line',
  };
}

// ── Outcome change by indicator (bar chart) ───────────────────────────────────

export async function outcomeChangeByIndicator(ctx: RequestContext): Promise<ChartData> {
  await requireOutcomeRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'outcome:*');
  const rows = await measurementsForRollup(ctx.prisma, {
    officeIds: scope,
    scaleCodes: [...OUTCOME_SCALE_CODES],
  });
  const changes = computeChangeByIndicator(rows);
  return {
    labels: changes.map((c) => c.indicatorName),
    values: changes.map((c) => c.avgDelta),
    chartType: 'bar',
  };
}

// ── Outcome progression for one indicator (quarterly avg, line chart) ─────────

export async function outcomeProgression(
  ctx: RequestContext,
  indicatorId: string,
): Promise<ChartData> {
  await requireOutcomeRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'outcome:*');
  const rows = await measurementsForRollup(ctx.prisma, {
    officeIds: scope,
    indicatorId,
  });

  // Latest ordinal reading per beneficiary per quarter
  type Entry = { valueNum: number; date: Date };
  const byQuarter = new Map<string, Entry[]>();
  const latestPerBenef = new Map<string, { row: MeasurementRollupRow; quarter: string }>();
  for (const r of rows) {
    if (r.scaleKind !== 'ordinal' || r.valueNum == null) continue;
    const quarter = quarterOf(r.measuredOn);
    const key = `${r.beneficiaryId}|${quarter}`;
    const prev = latestPerBenef.get(key);
    if (!prev || r.measuredOn > prev.row.measuredOn) latestPerBenef.set(key, { row: r, quarter });
  }
  for (const { row: r, quarter } of latestPerBenef.values()) {
    const arr = byQuarter.get(quarter) ?? [];
    arr.push({ valueNum: r.valueNum!, date: r.measuredOn });
    byQuarter.set(quarter, arr);
  }

  const quarters = Array.from(byQuarter.keys()).sort();
  const values = quarters.map((q) => {
    const entries = byQuarter.get(q) ?? [];
    const sum = entries.reduce((a, e) => a + e.valueNum, 0);
    return Math.round((sum / entries.length) * 100) / 100;
  });

  return { labels: quarters, values, chartType: 'line' };
}

// ── Engagements by pathway (bar chart) ────────────────────────────────────────

export async function engagementsByPathwayChart(ctx: RequestContext): Promise<ChartData> {
  await requireOutcomeRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'outcome:*');
  const rows = await engagementsByPathway(ctx.prisma, { officeIds: scope });
  return {
    labels: rows.map((r) => r.pathwayName),
    values: rows.map((r) => r.count),
    chartType: 'bar',
  };
}

// ── Caseload snapshot (table) ─────────────────────────────────────────────────

export interface CaseloadSnapshotItem extends CaseloadSnapshotRow {
  idleDays: number | null;
  officeName: string | null;
  centerName: string | null;
}

export async function caseloadSnapshot(ctx: RequestContext): Promise<CaseloadSnapshotItem[]> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await caseloadSnapshotRows(ctx.prisma, { officeIds: scope });
  const now = new Date();

  // Batch-resolve office names
  const officeIds = [...new Set(rows.map((r) => r.officeId).filter((v): v is string => v != null))];
  const offices = officeIds.length
    ? await ctx.prisma.office.findMany({ where: { id: { in: officeIds } }, select: { id: true, name: true } })
    : [];
  const officeNameById = new Map(offices.map((o) => [o.id, o.name ?? null]));

  // Batch-resolve center names
  const centerIds = [...new Set(rows.map((r) => r.centerId).filter((v): v is string => v != null))];
  const centers = centerIds.length
    ? await ctx.prisma.center.findMany({ where: { id: { in: centerIds } }, select: { id: true, name: true } })
    : [];
  const centerNameById = new Map(centers.map((c) => [c.id, c.name ?? null]));

  return rows.map((r) => ({
    ...r,
    idleDays: computeIdleDays(r.lastActivityDate, now),
    officeName: r.officeId ? (officeNameById.get(r.officeId) ?? null) : null,
    centerName: r.centerId ? (centerNameById.get(r.centerId) ?? null) : null,
  }));
}

// ── Age/gender distribution (rows for chart in service) ───────────────────────

export interface AgeGenderDistributionItem {
  ageGroup: string;
  genderCt: string;
  count: number;
}

export async function ageGenderDistribution(
  ctx: RequestContext,
): Promise<AgeGenderDistributionItem[]> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const rows = await ageGenderRows(ctx.prisma, { officeIds: scope });
  return computeAgeGenderDistribution(rows);
}

/** Group raw beneficiary rows into (ageGroup × genderCt) counts. Pure helper. */
export function computeAgeGenderDistribution(rows: AgeGenderRow[]): AgeGenderDistributionItem[] {
  const now = new Date();
  const counts = new Map<string, number>();
  for (const r of rows) {
    const ageGroup = computeAgeGroup(r.birthDate, now);
    const gender = r.genderCt ?? '(unknown)';
    const key = `${ageGroup}::${gender}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([key, count]) => {
    const [ageGroup, genderCt] = key.split('::') as [string, string];
    return { ageGroup, genderCt, count };
  });
}

function computeAgeGroup(birthDate: Date | null, now: Date): string {
  if (!birthDate) return '(unknown)';
  const age = now.getFullYear() - birthDate.getFullYear()
    - (now.getMonth() < birthDate.getMonth() || (now.getMonth() === birthDate.getMonth() && now.getDate() < birthDate.getDate()) ? 1 : 0);
  if (age < 6) return '0-5';
  if (age < 12) return '6-11';
  if (age < 18) return '12-17';
  if (age < 25) return '18-24';
  if (age < 35) return '25-34';
  if (age < 45) return '35-44';
  if (age < 55) return '45-54';
  if (age < 65) return '55-64';
  return '65+';
}

// ── Recent team activity (feed-style, last N app-log rows) ────────────────────

export interface RecentActivityItem {
  module: string;
  actor: string;
  action: string;
  target: string;
  when: string;
}

export async function recentTeamActivity(
  ctx: RequestContext,
  limit = 10,
): Promise<RecentActivityItem[]> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const isAdmin = scope === undefined;
  const rows = await ctx.prisma.unified_application_log.findMany({
    where: isAdmin ? {} : { userId: ctx.user?.id },
    orderBy: { createdAt: 'desc' },
    take: Math.min(limit, 50),
    select: { module: true, userId: true, actionType: true, metadata: true, createdAt: true },
  });

  // Batch-resolve user display names
  const userIds = [...new Set(rows.map((r) => r.userId).filter((v): v is string => v != null))];
  const users = userIds.length
    ? await ctx.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, firstName: true, lastName: true, email: true },
      })
    : [];
  const actorById = new Map(
    users.map((u) => [
      u.id,
      [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email || u.id,
    ]),
  );

  return rows.map((r) => ({
    module: r.module,
    actor: r.userId ? (actorById.get(r.userId) ?? r.userId) : 'system',
    action: r.actionType,
    target:
      typeof r.metadata === 'object' && r.metadata !== null && 'target' in r.metadata
        ? String((r.metadata as Record<string, unknown>).target ?? '')
        : '',
    when: r.createdAt.toISOString(),
  }));
}

// ── Monthly stats (month-scoped KPIs) ─────────────────────────────────────────

export interface MonthlyStatsDto {
  month: string; // YYYY-MM
  newBeneficiaries: number;
  enrollmentsStarted: number;
  enrollmentsClosed: number;
  formsApproved: number;
  activityHours: number;
}

export async function monthlyStats(
  ctx: RequestContext,
  opts: { year: number; month: number },
): Promise<MonthlyStatsDto> {
  await requireCaseRead(ctx);
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');

  const { year, month } = opts;
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1)); // exclusive

  const counts = await monthlyCounts(ctx.prisma, { officeIds: scope, start, end });

  const monthLabel = `${String(year)}-${String(month).padStart(2, '0')}`;
  return { month: monthLabel, ...counts };
}
