// @vitest-environment jsdom
/**
 * `analytics` — thin `call()` wrappers for /api/analytics/*. Each helper just
 * builds the URL (some with a `?weeks=`/`?indicatorId=` querystring) and returns
 * the parsed body. We assert the GET url per helper + the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchCaseKpis,
  fetchCasesByStatus,
  fetchEnrollmentsByService,
  fetchCasesPerOffice,
  fetchFormStatusBreakdown,
  fetchNewIntakesTrend,
  fetchFormsFinalizedTrend,
  fetchActivityHoursTrend,
  fetchRiskDistribution,
  fetchRiskByOffice,
  fetchRiskTrend,
  fetchOutcomeChangeByIndicator,
  fetchOutcomeProgression,
  fetchAvgOutcomeImprovement,
  fetchEngagementsByPathway,
  fetchCaseloadSnapshot,
  fetchAgeGenderDistribution,
  fetchRecentTeamActivity,
  fetchMonthlyStats,
} from './analytics';
import { ApiError } from './client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('simple GET endpoints', () => {
  it('each helper hits its fixed path', async () => {
    await fetchCaseKpis();
    expect(lastUrl()).toBe('/api/analytics/case-kpis');
    await fetchCasesByStatus();
    expect(lastUrl()).toBe('/api/analytics/cases-by-status');
    await fetchEnrollmentsByService();
    expect(lastUrl()).toBe('/api/analytics/enrollments-by-service');
    await fetchCasesPerOffice();
    expect(lastUrl()).toBe('/api/analytics/cases-per-office');
    await fetchFormStatusBreakdown();
    expect(lastUrl()).toBe('/api/analytics/form-status-breakdown');
    await fetchRiskDistribution();
    expect(lastUrl()).toBe('/api/analytics/risk-distribution');
    await fetchRiskByOffice();
    expect(lastUrl()).toBe('/api/analytics/risk-by-office');
    await fetchOutcomeChangeByIndicator();
    expect(lastUrl()).toBe('/api/analytics/outcome-change-by-indicator');
    await fetchEngagementsByPathway();
    expect(lastUrl()).toBe('/api/analytics/engagements-by-pathway');
    await fetchCaseloadSnapshot();
    expect(lastUrl()).toBe('/api/analytics/caseload-snapshot');
    await fetchAgeGenderDistribution();
    expect(lastUrl()).toBe('/api/analytics/age-gender-distribution');
  });
});

describe('querystring endpoints', () => {
  it('omits the param when undefined, serializes when set', async () => {
    await fetchNewIntakesTrend();
    expect(lastUrl()).toBe('/api/analytics/new-intakes-trend');
    await fetchNewIntakesTrend(8);
    expect(lastUrl()).toBe('/api/analytics/new-intakes-trend?weeks=8');
    await fetchFormsFinalizedTrend(4);
    expect(lastUrl()).toBe('/api/analytics/forms-finalized-trend?weeks=4');
    await fetchActivityHoursTrend(12);
    expect(lastUrl()).toBe('/api/analytics/activity-hours-trend?weeks=12');
    await fetchRiskTrend({ indicatorCode: 'r1' });
    expect(lastUrl()).toBe('/api/analytics/risk-trend?indicatorCode=r1');
    await fetchOutcomeProgression('i1');
    expect(lastUrl()).toBe('/api/analytics/outcome-progression?indicatorId=i1');
    await fetchAvgOutcomeImprovement({ scaleCode: 's', indicatorCode: 'i' });
    expect(lastUrl()).toContain('/api/analytics/avg-outcome-improvement?');
    expect(lastUrl()).toContain('scaleCode=s');
    await fetchRecentTeamActivity(5);
    expect(lastUrl()).toBe('/api/analytics/recent-team-activity?limit=5');
    await fetchMonthlyStats(2026, 6);
    expect(lastUrl()).toBe('/api/analytics/monthly-stats?year=2026&monthNum=6');
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(fetchCaseKpis()).rejects.toBeInstanceOf(ApiError);
    await expect(fetchCaseKpis()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
