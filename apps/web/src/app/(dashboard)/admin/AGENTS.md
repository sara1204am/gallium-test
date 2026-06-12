# AGENTS.md — apps/web/src/app/(dashboard)/admin

Back-office **admin section**. Every route here is admin-gated; the entry page is
`page.tsx` (admin landing). Each sub-module owns its own `AGENTS.md` — **read the
local one before editing that module**. This file is only the section index.

## Conventions

- **Access**: admin/super_admin only. Enforcement is server-side (Casbin ACL in
  `@/server/auth`, checked in each route's API handlers) — never trust the client gate.
- **Modals**: prefer the canonical `AppDialog` (`@/components/ui/AppDialog`) for new
  modals. Several modules still carry legacy PrimeReact `confirmDialog()` for
  imperative yes/no confirms — see the per-module `AGENTS.md` for what each uses.
- **i18n**: each module has its own next-intl namespace (e.g. `adminBugReports`,
  `adminLogs`, `reportDesigner`); see the local doc. No hardcoded user-visible strings.
- When you add or remove a module here, add/remove its row below and create its
  local `AGENTS.md` (skill `new-module-agents-md`).

## Modules (each has its own AGENTS.md)

- `alerts/` — broadcast alerts (state-driven create/detail/edit/confirm dialogs, CSV export).
- `anonymizer/` — data anonymization wizard + bulk flow.
- `audit/` — read-only viewer of `audit_access_log` (personal-data access searches).
- `bug-reports/` — admin triage queue (list/kanban + analytics) with detail drawer, SLA, merge.
- `catalogs/` — catalog management (import/export).
- `consent/` — versioned multilingual consent agreements (subject/staff audiences) + acceptances.
- `forge/` — operator console for the 4-stage AI codegen pipeline (extract→generate→apply→pr).
- `form-engine/` — Ga10Forms authoring studio (Dashboard + Workbench + Editor).
- `health/` — DB + BullMQ queue health and sync-telemetry panels (read-only polling).
- `import/` — unified bulk import v2 (CSV/XLSX wizard, parent + 1-N child, AI quality/error help).
- `logs/` — 4-tab unified log viewer (system/audit/app/entity) + AI-insights widget.
- `marketplace/` — internal form marketplace (publish listings, scope-pinned assignments).
- `offices/` — office tree/map management + trash.
- `person-account/` — admin view of beneficiary portal logins (magic-link + OTP).
- `queues/` — BullMQ job-queue monitoring board.
- `retention/` — data-retention policies (purge log rows older than N days).
- `schema-studio/` — dev-only AI Prisma-schema editor (prod 404).
- `settings/` — admin settings; only `settings/ai` is substantive (AI toggles + budget).
- `standalone-forms/` — standalone form intake (placements + single-use access tokens).
- `system-settings/` — system configuration (branding, portal, themes).
- `translations/` — Translation Manager (draft/publish, AI-assisted authoring, history).
- `users/` — back-office staff accounts (DataBrowser + Profile/Roles/Offices tabs).
