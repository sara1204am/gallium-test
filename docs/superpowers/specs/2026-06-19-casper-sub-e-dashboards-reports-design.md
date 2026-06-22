# Casper → gallium · Sub-project E: Domain dashboards + pre-built reports

**Date:** 2026-06-19
**Branch:** `feat/casper-review`
**Predecessors:** A+B (cases), C (forms approval), D (outcomes) — all done. Roadmap: memory `legacy-casper-migration-decisions` (E = case-management dashboard widgets + 11 pre-built reports). Legacy recon: `casper-zn45` dashboard widgets + `modules/reports/*`.

## Context
Legacy Casper has a case-management dashboard (tabs Overview/Activity/Outcomes/System) of ~24 domain widgets and ~11 pre-built reports. gallium has a native **Dashboard Builder** (widget catalog → resolver → renderer) and a **report canvas** system (PDF templates), but NO case/outcome domain widgets or reports. E adds them, computing aggregations **server-side + office-scoped** (legacy did most client-side). Reuses D's outcome data + the denormalized `beneficiary.riskLevelCt` / `measurement.officeId`.

## Convention
Functional parity, native gallium. Reuse: the Dashboard Builder (`WidgetType` union + `widget-data.service.ts` resolvers + existing `kpi`/`chart`/`list` renderers — `chartType:'pie'`=donut, `'bar'`, `'line'`), `beneficiary.repository.ts` aggregation patterns (`groupBy`, `$queryRaw` + `padDailySeries`), D's `measurement`/`beneficiary.riskLevelCt`, `resolveOfficeScope`, PrimeReact `Chart`. Casbin: reuse `beneficiary:*` (case/enrollment/activity widgets+reports) and `outcome:*` (outcome widgets+reports) — no new resource. i18n en+es (`[TODO]` others). System-metrics tab (W-24..31) is OUT (already covered by gallium admin infra-metrics / out of domain scope).

## Scope (sub-project E) — 3 slices

### Slice E1 — Analytics backbone (server-side, office-scoped)
New `apps/web/src/server/repositories/case-analytics.repository.ts`, `outcome-analytics.repository.ts` (+ a couple risk `groupBy`s on `beneficiary.repository.ts`), and `apps/web/src/server/services/analytics.service.ts` exposing org-wide rollups (each takes resolved `officeIds`; `enforce` beneficiary:*/outcome:* read). Endpoints under `/api/analytics/*`. Functions (calcs from recon):
- **Case:** `caseKpis` (totalBeneficiaries, activeCases `caseStatus=open & not archived`, activeEnrollments = distinct beneficiaries with an open `center_enrollment`, formsPendingValidation = `beneficiary_form_assignment.formStatus='pending_approval'`); `casesByStatus` (groupBy caseStatus, archived bucket); `enrollmentsByService` (open center_enrollment count per service — join center_enrollment→service); `casesPerOffice` (beneficiary groupBy officeId, names); `formStatusBreakdown` (assignment formStatus counts).
- **Activity:** `newIntakesByWeek` (beneficiary.createdAt bucketed by ISO week, last 12); `formsFinalizedByWeek` (assignment approvedAt/formStatus='approved' by week); `activityHoursByPeriod` (SUM activity_event.hours by week, office-scoped via beneficiary join); `formsFinalizedThisWeek` KPI; `avgDaysToFinalize` (avg approvedAt−assignedAt for approved).
- **Outcomes (reuse D + new org rollups, filter `measurement.officeId IN scope`):** `avgOutcomeImprovement` (group measurement by beneficiary+indicator+scale, ordinal scales w/ ≥2 readings, delta=latest−first, mean across groups); `outcomeChangeByIndicator` (same, accumulate per indicator+scale → avgDelta + n, sorted); `outcomeProgression(indicatorId)` (avg valueNum by scale+quarter); `riskDistribution` (`beneficiary.groupBy(riskLevelCt)` — denormalized, cheap); `riskByOffice` (`beneficiary.groupBy(officeId,riskLevelCt)`); `riskTrend` (measurement where indicator=overall_case_risk, % high+critical per quarter); `engagementsByPathway` (open engagement count per pathway).
- **Report-specific:** `caseloadSnapshot` (open enrollments + each beneficiary's last activity_event date → idleDays; KPIs total/idle≥14/idle≥30); `ageGenderDistribution` (beneficiary birthDate→age buckets × genderCt); `recentTeamActivity` (reuse listHistory, top 50). Rule: NEVER pool PROF_1_5 + LIKERT_1_5; latest-per-beneficiary by max measuredOn.
- Tests (vitest): the non-trivial calcs (avgImprovement delta, riskDistribution, idleDays, weekly buckets) + office-scope filtering + enforce gating.

### Slice E2 — Dashboard widgets + seeded "Case management" dashboard
Register new `WidgetType`s (existing kinds; no new renderer): KPIs `kpi.casesActive`, `kpi.enrollmentsActive`, `kpi.formsPendingValidation`, `kpi.avgOutcomeImprovement`; charts `chart.casesByStatus`(pie), `chart.enrollmentsByService`(bar), `chart.casesByOffice`(bar), `chart.riskDistribution`(pie), `chart.riskTrend`(line), `chart.outcomeChangeByIndicator`(bar), `chart.engagementsByPathway`(bar), `chart.newIntakesTrend`(line), `chart.formsFinalizedTrend`(line). Each: add to `WidgetType` union (`packages/shared/src/types/dashboard.ts`) + `widgetTypeEnum` (`schemas/dashboard.ts`) + `DASHBOARD_CATALOG` (`constants/dashboard-catalog.ts`) + a resolver in `widget-data.service.ts` (reusing E1 functions; return `KpiData`/`ChartData`). Seed a "Case management" dashboard (`seed-admin.ts seedDashboards`) for admin/editor with these widgets. i18n catalog names under `dashboardPages.builder`.

### Slice E3 — Insights reports module (11 pre-built reports)
New section `/insights` (nav category "Insights", `pi pi-chart-bar`) with an index `/insights` listing the reports + a page per report `/insights/<slug>` (RSC shell + `'use client'` chart/table from the E1 endpoints; PrimeReact Chart + DataTable; office-scoped server-side; date/indicator filters where noted). The 11 (legacy parity, real-data only — drop FOC mockup sections):
1. **caseload-snapshot** — active enrollments table (caseCode, name, office, service, enrolled, lastActivity, idleDays + severity) + KPIs (total/idle≥14/idle≥30) + donut by service.
2. **active-by-service-office** — stacked bar service×office + per-office/per-service tables.
3. **enrollment-flow** — grouped bar started vs closed per month (last 12) + KPIs.
4. **forms-completion** — last 30d form completion by status (approved/pending/draft) + rates.
5. **age-gender** — population pyramid (age buckets × gender) + table + KPIs.
6. **recent-activity** — team activity feed (top 50, with names).
7. **monthly-stats** — month picker; real-data sections (active/new/closed per service, hours per center, gender+age, multi-service counts) as printable tables; "Print / PDF" via `window.print()` + print CSS. (No mockup distributions.)
8. **outcome-trend** — indicator dropdown → avg valueNum by scale per month (line, never pool scales).
9. **outcome-change** — ranked bar avgDelta per indicator+scale + table.
10. **risk-by-office** — stacked bar risk levels × office + totals panel.
11. **pathway-engagement** — grouped bar open vs closed per pathway + table.
i18n en+es. Nav entry.

**Out of scope:** System/infra widgets (gallium already has admin infra-metrics + ai-usage); report-canvas PDF integration (Insights reports are interactive pages; monthly-stats uses print CSS not @react-pdf); the required-docs completeness gauge (legacy was 100% demo — defer); monthly-stats FOC-specific mockup sections (community 4:3:3 splits, scaleSplit weights, health/socio-economic) — replaced by real-data tables only. Marketplace/subscriptions/broadcasting (existing report-canvas features) untouched.

## Risks / decisions
- **Server-side aggregation** (vs legacy client-side) — office-scoped via `resolveOfficeScope` on every endpoint; `measurement.officeId`/`beneficiary.riskLevelCt` denormalized make risk rollups simple `groupBy`. Time-series via `$queryRaw` + `date_trunc` (mirror `trendByDay`), zero-filled in the service.
- **Never pool PROF_1_5 + LIKERT_1_5** for the same indicator (separate series). Latest-per-beneficiary risk by max `measuredOn`.
- New section `/insights` (not `/reports`, which is the existing canvas hub) to avoid collision. Widgets live in the Builder (native), detailed reports in `/insights`.
- Reuse `beneficiary:*` / `outcome:*` Casbin (queries hit those models) — no new resource/seed-acl needed.
- `activity_event` has no `officeId` → scope via `beneficiary.officeId` join.
- Empty-data: every widget/report renders a clean empty state (most demo data is sparse until forms are approved).

## Plan
`docs/superpowers/plans/2026-06-19-casper-sub-e-dashboards-reports.md`. 3 tasks (E1 backbone+tests → E2 widgets+seed → E3 insights reports), E3 parallelizable across disjoint report pages. No migration (read-only over existing models) → no dev-server restart needed.
