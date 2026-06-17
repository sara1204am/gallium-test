# Bug Reports module (`/admin/bug-reports`)

Admin triage queue for user-submitted bug reports: list/kanban, detail drawer with
status workflow, comments, assignment, escalation, SLA tracking, duplicate merge,
export, bulk actions, plus an analytics sub-page. The user-facing submit side lives
elsewhere (`/api/bug-reports/*`, `/api/user/bug-reports/*` + the global bug-reporter store).

## Structure

```
bug-reports/
├── page.tsx                         # RSC shell + <BugReportsList/>
├── analytics/page.tsx               # RSC shell + <BugReportAnalytics/> (charts/cache)
└── _components/
    ├── BugReportsList.tsx           # 'use client' — <DataBrowser moduleId="admin-bug-reports">,
    │                                #   table+kanban, status/severity filters, SLA column, bulk bar,
    │                                #   row click → detail drawer. Listens for `bug-reporter:submitted`.
    ├── BugReportDetailDrawer.tsx    # AppDialog-based detail: TabMenu (info/comments/history/assignment),
    │                                #   composes the section components below.
    ├── BugReportStatusChanger.tsx   # status transition control
    ├── BugReportStatusHistory.tsx   # audit trail of status changes
    ├── BugReportCommentsSection.tsx # threaded comments
    ├── BugReportAssignmentSection.tsx
    ├── BugReportEscalateButton.tsx
    ├── BugReportDuplicateMerge.tsx  # AppDialog — merge into a canonical report (duplicateOf)
    ├── BugReportSLABadge.tsx        # SLA freshness pill from createdAt
    ├── BugReportBulkActions.tsx     # bulk status/assign over selected ids
    ├── BugReportExportButton.tsx    # CSV/export trigger
    └── BugReportAnalytics.tsx       # analytics widgets for analytics/page.tsx
```

## Conventions

- **i18n:** `useTranslations('adminBugReports')` (+ `.status`/`.severity`/`.priority`/`.columns`
  sub-namespaces). Not under `adminPages`.
- **Modals:** detail drawer and duplicate-merge use `AppDialog` from `@/components/ui/AppDialog`
  (the standard dialog primitive) — not the `.g-modal` ad-hoc pattern.
- **Data:** `BugReportsList` fetches `GET /api/admin/bug-reports` directly via `fetch` (cursor +
  filter params, returns `{ items, nextCursor }`). Other endpoints: `[id]` (detail/update),
  `analytics`, `batch` (bulk), `export`, `jobs`. CSRF via `getCsrfToken` from `@/lib/api/client`.
- **Server:** routes under `app/api/admin/bug-reports/*` → `bug-report.service.ts` →
  `bug-report.repository.ts`. Casbin resource `bug-report:*` (read/write per action).
- **DB:** `bug_report`, `bug_report_comment`, `bug_report_assignment`, `bug_report_history`,
  `bug_report_analytics_cache` (`apps/web/prisma/schema.prisma`).
- Statuses: open / in_progress / resolved / closed / escalated. Severity low/medium/high;
  priority low/medium/high/critical.

## Notes

- `escalated` and `dup` render with custom inline styling (purple) on top of PrimeReact `Tag`.
- Refresh after mutations invalidates the TanStack query key `['admin-bug-reports','list']` —
  bumping the local `refreshToken` alone won't refetch (see WHY comment in `BugReportsList`).
