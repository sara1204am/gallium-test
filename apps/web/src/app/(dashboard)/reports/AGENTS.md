# Reports module (run / history / custom)

Staff-facing report *runner*: pick a template, fill params, render or export
(async job + poll), browse execution history, and run custom query-builder
definitions. Authoring of report layouts lives in the separate `reports-builder`
module (Report Designer).

## Layout

```
reports/
├── layout.tsx          Cookie gate (redirects to /login?next=/reports)
├── page.tsx            RSC shell (header + caption). Reads ?runId and
│                       FEATURE_DYNAMIC_QUERY_BUILDER → <ReportsClient>
└── reports-client.tsx  Tabs: run / history / custom. Template list, param form,
                        submitRenderJob / submitExportJob + pollJobStatus,
                        buildDownloadUrl, executions history, CustomReportRunner.
```

UI leaf: `components/reports/CustomReportRunner`. Client APIs:
`lib/api/reports.ts` (templates/jobs/executions) and
`lib/api/report-definition.ts` (custom definitions).

## Backend

- Services `server/services/report-runner.service.ts`,
  `report-definition.service.ts`; repositories `report-template.repository.ts`,
  `report-execution.repository.ts`, `report-definition.repository.ts`.
- Prisma models: `report_template`, `report_execution`, `report_definition`,
  `report_definition_h`, `report_subreport`.
- API under `/api/reports/**`: `templates`, `definitions`, `jobs`, `executions`,
  `pdf`, `assets`, `data-sources`, `query-builder`, `ai`, `[id]`.

## Conventions

- No `AppDialog` in this route (tabbed full-page UI; export menu is inline).
- i18n: `useTranslations('dashboardPages')`, key prefix `reports.*`.
- Long-running renders/exports are async jobs — submit then poll `pollJobStatus`;
  don't block on a synchronous request.
- The "custom" tab is gated by `FEATURE_DYNAMIC_QUERY_BUILDER`.
