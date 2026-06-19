// Client-side typed helpers for the analytics API (E1 backbone endpoints).
// All helpers use the shared `call()` helper (silent token refresh, credentials).
import { call } from './client';
import type { ChartData, KpiData } from '@ga10/shared';
import type {
  CaseKpisDto,
  CaseloadSnapshotItem,
  AgeGenderDistributionItem,
  RecentActivityItem,
  RiskByOfficeDto,
  MonthlyStatsDto,
} from '@/server/services/analytics.service';

// Re-export DTO types for consumers (E2/E3 widgets + report pages).
export type {
  CaseKpisDto,
  CaseloadSnapshotItem,
  AgeGenderDistributionItem,
  RecentActivityItem,
  RiskByOfficeDto,
  MonthlyStatsDto,
};

function qs(params: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) p.set(k, String(v));
  }
  const str = p.toString();
  return str ? `?${str}` : '';
}

// ── Case KPIs ─────────────────────────────────────────────────────────────────

export function fetchCaseKpis(): Promise<CaseKpisDto> {
  return call('/api/analytics/case-kpis');
}

// ── Case by status ────────────────────────────────────────────────────────────

export function fetchCasesByStatus(): Promise<ChartData> {
  return call('/api/analytics/cases-by-status');
}

// ── Enrollments by service ────────────────────────────────────────────────────

export function fetchEnrollmentsByService(): Promise<ChartData> {
  return call('/api/analytics/enrollments-by-service');
}

// ── Cases per office ──────────────────────────────────────────────────────────

export function fetchCasesPerOffice(): Promise<ChartData> {
  return call('/api/analytics/cases-per-office');
}

// ── Form status breakdown ─────────────────────────────────────────────────────

export function fetchFormStatusBreakdown(): Promise<ChartData> {
  return call('/api/analytics/form-status-breakdown');
}

// ── New-intakes trend ─────────────────────────────────────────────────────────

export function fetchNewIntakesTrend(weeks?: number): Promise<ChartData> {
  return call(`/api/analytics/new-intakes-trend${qs({ weeks })}`);
}

// ── Forms-finalized trend ─────────────────────────────────────────────────────

export function fetchFormsFinalizedTrend(weeks?: number): Promise<ChartData> {
  return call(`/api/analytics/forms-finalized-trend${qs({ weeks })}`);
}

// ── Activity hours trend ──────────────────────────────────────────────────────

export function fetchActivityHoursTrend(weeks?: number): Promise<ChartData> {
  return call(`/api/analytics/activity-hours-trend${qs({ weeks })}`);
}

// ── Risk distribution ─────────────────────────────────────────────────────────

export function fetchRiskDistribution(): Promise<ChartData> {
  return call('/api/analytics/risk-distribution');
}

// ── Risk by office ────────────────────────────────────────────────────────────

export function fetchRiskByOffice(): Promise<RiskByOfficeDto[]> {
  return call('/api/analytics/risk-by-office');
}

// ── Risk trend ────────────────────────────────────────────────────────────────

export function fetchRiskTrend(opts?: { indicatorCode?: string }): Promise<ChartData> {
  return call(`/api/analytics/risk-trend${qs({ indicatorCode: opts?.indicatorCode })}`);
}

// ── Outcome change by indicator ───────────────────────────────────────────────

export function fetchOutcomeChangeByIndicator(): Promise<ChartData> {
  return call('/api/analytics/outcome-change-by-indicator');
}

// ── Outcome progression (single indicator) ────────────────────────────────────

export function fetchOutcomeProgression(indicatorId: string): Promise<ChartData> {
  return call(`/api/analytics/outcome-progression${qs({ indicatorId })}`);
}

// ── Avg outcome improvement ───────────────────────────────────────────────────

export function fetchAvgOutcomeImprovement(opts?: {
  scaleCode?: string;
  indicatorCode?: string;
}): Promise<KpiData> {
  return call(
    `/api/analytics/avg-outcome-improvement${qs({
      scaleCode: opts?.scaleCode,
      indicatorCode: opts?.indicatorCode,
    })}`,
  );
}

// ── Engagements by pathway ────────────────────────────────────────────────────

export function fetchEngagementsByPathway(): Promise<ChartData> {
  return call('/api/analytics/engagements-by-pathway');
}

// ── Caseload snapshot ─────────────────────────────────────────────────────────

export function fetchCaseloadSnapshot(): Promise<{ rows: CaseloadSnapshotItem[] }> {
  return call('/api/analytics/caseload-snapshot');
}

// ── Age/gender distribution ───────────────────────────────────────────────────

export function fetchAgeGenderDistribution(): Promise<{ rows: AgeGenderDistributionItem[] }> {
  return call('/api/analytics/age-gender-distribution');
}

// ── Recent team activity ──────────────────────────────────────────────────────

export function fetchRecentTeamActivity(limit?: number): Promise<{ rows: RecentActivityItem[] }> {
  return call(`/api/analytics/recent-team-activity${qs({ limit })}`);
}

// ── Monthly stats (month-scoped KPIs) ─────────────────────────────────────────

export function fetchMonthlyStats(year: number, month: number): Promise<MonthlyStatsDto> {
  return call(`/api/analytics/monthly-stats${qs({ year, monthNum: month })}`);
}
