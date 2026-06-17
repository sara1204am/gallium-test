# Reports module (v2 — staff hub)

Staff-facing reports surface: author report templates on a visual canvas,
schedule and broadcast them, browse generation history, and share via the
marketplace. This replaced the legacy v1 "report runner" (run/history/custom
tabs over `report_template`/`report_execution`) — those tables and the
`reports-client.tsx` runner were dropped in `drop_legacy_reports_module`; the v2
model lives in `report_template_v2` + friends.

## Layout

```
reports/
├── layout.tsx        Cookie gate (redirects to /login?next=/reports)
├── page.tsx          Reports Hub — navigation cards + "Create Report" CTA that
│                     opens the datasource <WizardModal> (WIZ-EPIC). i18n: reports.hub
├── templates/        List (TemplatesTable) + NewTemplateButton; review/ = approval queue
├── designer/[id]/    Canvas authoring (Figma/Tableau-style). Has its own AGENTS.md
├── subscriptions/    Cron-scheduled recurring generation: list + new/
├── broadcasting/     Bulk fan-out delivery: list + new/ + [id] (BroadcastDetailClient)
├── generated/        Generated-report history (GeneratedReportList)
├── marketplace/      Publish / discover / import shared templates
└── admin/            Admin tools: api-keys, monitor (BullMQ queue), pki, settings
```

Cross-feature UI leaves live in `@/components/reports/*` (hub help, wizard,
designer workspace, viewer, table shells). The canvas model is `CanvasState`
from `@ga10/shared`.

## Backend

- HTTP under `/api/reports/**` — see `src/app/api/reports/AGENTS.md` for the
  route map and the service-layer rule (handlers never import Prisma).
- Services: `@/server/services/report-*.service.ts` (template, subscription,
  broadcasting, generate, generated, metrics, pki, v1-api, marketplace, acl,
  api-key, import) + the deeper engine/pki/scheduler/queries logic in
  `@/server/reports/*` (see `src/server/reports/AGENTS.md`).
- Prisma models: `ReportTemplate` (`report_template_v2`),
  `report_template_version`, `GeneratedReport` (`generated_report`),
  `report_subscription`, `Broadcasting`, `pki_certificate`, plus report API keys
  and document-import rows.

## Conventions

- i18n: `useTranslations('reports.<area>')` (hub uses `reports.hub`); the staff
  pages live under the `reports.*` namespace. No hardcoded user-visible strings.
- Auth: the cookie gate is coarse; fine-grained access is enforced per route via
  Casbin (`report:*`, `datasource:*`) in the service layer — never trust the page.
- Long-running renders/exports and broadcasts are async (BullMQ) — submit then
  poll status/progress; don't block on a synchronous request.
- Admin pages (`admin/*`) are visible only to admins AND re-checked server-side
  (`report:settings` / `report:pki` / `report:apikey` admin).
