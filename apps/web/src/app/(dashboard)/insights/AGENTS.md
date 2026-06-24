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
├── _lib/insights-scaffold.tsx      # shared layout shell (docked controls + scroll region)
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
  in `<InsightsScaffold>` (`_lib/insights-scaffold.tsx`), which owns the scroll
  boundary below the header: an optional docked `controls` slot (Dropdown,
  Calendar/Print, future filters) over a scroll region. Use `scroll={false}` +
  the `.ins-table` helper (with `<DataTable scrollable scrollHeight="flex">`) for
  table-first reports so the table fills the height with a sticky header + pinned
  paginator. Do NOT make a report `body` scroll directly — the scaffold owns it.
- **i18n:** namespace `insights.*` — one sub-namespace per report
  (`insights.caseloadSnapshot`, `insights.ageGender`, …) plus `insights.enums`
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
