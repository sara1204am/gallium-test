# Casper Sub-project E — Dashboards + pre-built reports Implementation Plan

> REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Case-management + outcome dashboard widgets (native Dashboard Builder) and an Insights module of 11 pre-built reports, all backed by server-side office-scoped aggregations.

**Spec:** `docs/superpowers/specs/2026-06-19-casper-sub-e-dashboards-reports-design.md`. **Branch:** feat/casper-review. **Stack:** Next.js, Prisma, Zod, Vitest, next-intl, PrimeReact (Chart + DataTable). **NO migration** (read-only over existing models — no dev-server restart needed). Login admin@ga10.com/sample, :3650. Conventions: services→repos→zod→routes; `resolveOfficeScope(ctx,'beneficiary:*'|'outcome:*')`; `$queryRaw` + zero-fill for time-series (mirror `beneficiary.repository.ts trendByDay`); NO `any`.

---

### Task E1: Analytics backbone (repos + service + endpoints + tests)
**Files:** create `apps/web/src/server/repositories/case-analytics.repository.ts`, `apps/web/src/server/repositories/outcome-analytics.repository.ts`; add risk `groupBy` to `apps/web/src/server/repositories/beneficiary.repository.ts`; create `apps/web/src/server/services/analytics.service.ts`; `apps/web/src/server/http/schemas/analytics.ts`; routes `apps/web/src/app/api/analytics/<fn>/route.ts` (or one `/api/analytics/route.ts` with a `?metric=` switch — prefer per-metric route files for clarity); client `apps/web/src/lib/api/analytics.ts`; tests.
- [ ] **beneficiary.repository.ts**: add `groupByRiskLevel(prisma,{officeIds?})` (`groupBy(['riskLevelCt'])`) and `groupByOfficeRisk(prisma,{officeIds?})` (`groupBy(['officeId','riskLevelCt'])`), softDelete:false, office-scope filter — mirror existing `groupByStatus`.
- [ ] **case-analytics.repository.ts**: `caseStatusCounts`, `activeCaseCount`, `activeEnrollmentBeneficiaryCount` (distinct beneficiaryId over open center_enrollment, office-scoped via beneficiary join), `formsPendingValidationCount` (assignment formStatus='pending_approval'), `enrollmentsByService` (open center_enrollment → service name+count), `casesPerOffice`, `formStatusBreakdown`, `newIntakesByWeek`(`$queryRaw date_trunc('week')` on beneficiary.created_at, 12 weeks), `formsFinalizedByWeek`(assignment approvedAt where formStatus='approved'), `activityHoursByWeek`(SUM activity_event.hours join beneficiary for office scope), `formsFinalizedThisWeek`, `avgDaysToFinalize`, `caseloadSnapshotRows` (open enrollments + last activity_event date per beneficiary → idleDays computed in service), `ageGenderRows` (beneficiary birthDate+genderCt, not anonymized). All accept `officeIds?: string[]` (undefined=all). Type every row (NO any; use `$queryRaw<Row[]>` with a typed Row + `Prisma.sql`/`Prisma.join`).
- [ ] **outcome-analytics.repository.ts** (filter `measurement.officeId IN officeIds` when scoped): `measurementsForRollup({scaleCodes?, indicatorId?, indicatorCode?, officeIds?})` (raw rows: beneficiaryId, indicatorId, indicatorCode, scaleId, scaleCode, valueNum, valueCode, measuredOn) for client-free server aggregation; `engagementsByPathway` (open engagement count per pathway). Helpers compute in the SERVICE: avgImprovement, changeByIndicator, progression(by quarter), riskTrend(quarterly % high+critical) — keep the SQL fetch in repo, the grouping/delta math in the service (pure, unit-testable).
- [ ] **analytics.service.ts**: one exported fn per metric the widgets/reports need (see spec E1 list). Each: `const scope = await resolveOfficeScope(ctx, <resource>)` (beneficiary:* for case/activity, outcome:* for outcomes); `enforce` read; call repo; shape DTO. Pure calc helpers (delta/quarter-bucket/idleDays) exported for tests. NEVER pool PROF_1_5+LIKERT_1_5; latest-per-beneficiary by max measuredOn.
- [ ] **Zod + routes**: `analytics.ts` schemas (query params: optional `officeId`, `days`, `indicatorId`, `month`); route handlers withAuth per metric returning the service DTO. **Client** `analytics.ts` helpers (typed). NO `any`.
- [ ] **Tests** (vitest, mock prisma/acl/office-scope): avgImprovement (≥2 readings delta mean; <2 ignored; ordinal-only), changeByIndicator ordering, riskDistribution counts, idleDays from last activity, weekly bucket zero-fill, scope passed to repo, enforce gating. 
- [ ] typecheck 0; `vitest run src/server` green. Commit `feat(casper-e): analytics backbone — case + outcome aggregations + endpoints + tests`.

### Task E2: Dashboard widgets + seeded Case-management dashboard
**Files:** `packages/shared/src/types/dashboard.ts`, `packages/shared/src/schemas/dashboard.ts`, `packages/shared/src/constants/dashboard-catalog.ts`; `apps/web/src/server/services/widget-data.service.ts`; `apps/web/prisma/seed-admin.ts` (seedDashboards); messages.
- [ ] Add WidgetTypes to the union + `widgetTypeEnum` + `DASHBOARD_CATALOG` (kind/cat/icon/tone/size/name/desc): `kpi.casesActive`, `kpi.enrollmentsActive`, `kpi.formsPendingValidation`, `kpi.avgOutcomeImprovement`, `chart.casesByStatus`(pie), `chart.enrollmentsByService`(bar), `chart.casesByOffice`(bar), `chart.riskDistribution`(pie), `chart.riskTrend`(line), `chart.outcomeChangeByIndicator`(bar), `chart.engagementsByPathway`(bar), `chart.newIntakesTrend`(line), `chart.formsFinalizedTrend`(line).
- [ ] Add a resolver per type in `widget-data.service.ts` `RESOLVERS`, each calling the E1 service fn and returning `KpiData` (`{value,label,tone,icon,trend?,drill?}`) or `ChartData` (`{labels,values,chartType}`). Reuse existing kinds → no renderer changes. (For pie/bar/line use the existing ChartWidget.)
- [ ] Seed a "Case management" dashboard in `seedDashboards()` for admin + editor (a second `prisma.dashboard.upsert` with a fixed seed id + a layout of the new widgets via the existing instance-builder). 
- [ ] i18n: catalog `name`/`desc` keys under `dashboardPages.builder` (en+es +`[TODO]`).
- [ ] typecheck 0. Verify a widget resolves (quick: `vitest` or a smoke fetch is optional — full verify in E-T5? no, E has no T5; verify in E3 Playwright). Commit `feat(casper-e): case + outcome dashboard widgets + seeded Case-management dashboard`.

### Task E3: Insights reports module (11 reports) + nav
**Files:** `apps/web/src/app/(dashboard)/insights/page.tsx` (index) + `insights/<slug>/page.tsx`+`<slug>-client.tsx` for each of the 11; `apps/web/src/components/AppShell/nav-config.ts` (Insights category or Tools item); client api (reuse `analytics.ts`); messages. May be split across parallel agents on disjoint report folders.
- [ ] Nav: add an "Insights" entry (category `pi pi-chart-bar` with items, or a single `link('/insights','pi pi-chart-bar','items.insights')` in Tools). i18n `navigation.items.insights` (+ per-report if listed).
- [ ] `/insights` index: cards/list linking the 11 reports (title + description), grouped (Cases / Activity / Outcomes).
- [ ] Each report page (RSC shell + client): fetch its E1 endpoint(s) via TanStack `useQuery`, render PrimeReact `Chart` (pie/bar/line per spec) + `DataTable` + KPI tiles + empty state. Filters where the spec notes (enrollment-flow=12mo fixed; forms-completion=30d; outcome-trend=indicator dropdown; monthly-stats=month picker + print). Slugs + shapes per spec E3 list (1–11).
- [ ] monthly-stats: month picker → real-data tables (active/new/closed per service, hours per center, gender+age, multi-service) + "Print / PDF" button (`window.print()`) + a print-media CSS that hides app chrome.
- [ ] i18n en+es (+`[TODO]`) for all report titles/headers/empty states (namespace `insights`).
- [ ] typecheck 0. Commit `feat(casper-e): Insights module — 11 pre-built case/outcome reports + nav + i18n`.

### Task E4: Verification gate (Playwright)
- [ ] typecheck 0 + all E unit tests pass + `vitest run src/server` green.
- [ ] Playwright (login admin@ga10.com/sample, :3650): (a) seed/approve a couple of bound forms on 1–2 beneficiaries (reuse C/D flow) so there's outcome+case data; (b) open the seeded "Case management" dashboard → widgets render real numbers (cases active, risk distribution, etc.) not errors; (c) visit each `/insights/<slug>` → renders chart+table or a clean empty state, no console errors; (d) monthly-stats print preview works. Capture screenshots of the dashboard + 2–3 key reports. Clean up test data.

## Self-review notes
- Coverage: backbone+tests (E1), widgets+seed (E2), 11 reports+nav (E3), verify (E4).
- Risks: (a) office-scope every aggregation (pass resolved scope to repo; admin=undefined=all); (b) `$queryRaw` typed rows + `Prisma.join` for IN-lists, zero-fill in service; (c) never pool scales; (d) `widgetTypeEnum` is strict — update BOTH union + zod or the API rejects the source; (e) empty states everywhere (sparse demo data).
- Reuses D's `outcome.repository`/denormalized risk; no new migration, no Casbin resource.
