# Insights module (`/insights`)

Read-only analytics dashboards for the Casper case-management domain (sub-project E).
Each report is its own route: a server `page.tsx` (RSC shell, `getTranslations`) +
a `*-client.tsx` (`'use client'`, charts via the shared chart components). There is
no CRUD here — every page only fetches aggregated, office-scoped numbers.

## Structure

```
insights/
├── AGENTS.md                       (this file)
├── page.tsx                        # index: links to the 11 reports
├── _lib/insights-scaffold.tsx      # shared shell: controls + Print/PDF button + print CSS
├── _lib/insights-scaffold.test.tsx # scaffold layout/region/controls tests (RTL)
├── _lib/localize-labels.ts         # maps server enum codes → localized labels
├── caseload-snapshot/              # KPI snapshot
├── monthly-stats/                  # new intakes / finalized forms per month
├── age-gender/                     # demographic distribution
├── risk-by-office/                 # risk level × office
├── active-by-service-office/       # active cases by service & office
├── enrollment-flow/                # enrollments by service
├── forms-completion/               # form status breakdown + finalized trend
├── pathway-engagement/             # engagements by pathway
├── outcome-trend/                  # measurement progression over time
├── outcome-change/                 # avg outcome improvement by indicator
└── recent-activity/                # recent team activity feed
    └── (each: page.tsx + <name>-client.tsx)
```

## Conventions

- **Layout:** every report `page.tsx` is a bounded flex column (`height:100%`,
  `overflow:hidden`) with a pinned `header` (`flexShrink:0`) and a `body`
  (`flex:1; minHeight:0; overflow:hidden`). The `*-client.tsx` return is wrapped
  in `<InsightsScaffold>` (`_lib/insights-scaffold.tsx`), which owns the boundary
  below the header: a top bar with an optional left-docked `controls` slot
  (Dropdown, month Calendar, future filters) over a scroll region. Use
  `scroll={false}` + the `.ins-table` helper (with `<DataTable scrollable
  scrollHeight="flex">`) for table-first reports so the table fills the height
  with a sticky header + pinned paginator. Do NOT make a report `body` scroll
  directly — the scaffold owns it.
- **Print/PDF:** the scaffold renders the Print/PDF button on EVERY report (top
  bar, right) and owns the shared `@media print` framework — it hides app +
  report chrome (`.no-print`, sidebar, topbar, FABs incl. `FabDockToggle`) and
  flattens the fixed-height/`overflow:hidden` app-shell ancestors to block flow
  so the report paginates. Each `page.tsx` MUST tag its breadcrumb `<p>`
  `.ins-crumb` (hidden in print) and its body `<div>` `.ins-page-body`
  (flattened). Do NOT add a per-report Print button or print CSS — the scaffold
  is the single owner.
- **i18n:** namespace `insights.*` — `insights.common` for module-wide labels
  (e.g. `insights.common.print`), one sub-namespace per report
  (`insights.caseloadSnapshot`, `insights.ageGender`, …), plus `insights.enums`
  for code→label maps. All strings via next-intl; keys exist in all 7 locales
  (real en/es; fr/de/it/pt/ar carry `[TODO]` English stubs — refine later).
- **Client data:** import API fns from `@/lib/api/analytics` and `@/lib/api/outcome`.
  NEVER `fetch()` raw and NEVER import `@/server/*` or `@prisma/client` in a client file.
- **Server:** routes under `src/app/api/analytics/*` → `withAuth` (GET, `csrf:false`) +
  Zod query schema (`src/server/http/schemas/analytics.ts`) → `analytics.service.ts` →
  `case-analytics.repository.ts` / `outcome-analytics.repository.ts` (parameterized
  `$queryRaw` only). The service enforces `beneficiary:*` / `outcome:*` read and applies
  `scope.officeIds` (admin = all, `['__none__']` = no access). No data leaves the caller's offices.
- **Read-only:** no mutations, so no module-owned write endpoints.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/data-layer.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Open questions / future work

- fr/de/it/pt/ar translations are `[TODO]` stubs.
- Add E2E coverage for at least the caseload-snapshot + outcome-trend reports.
