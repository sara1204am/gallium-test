# Logs module (`/admin/logs`)

Unified admin log viewer with five tabbed browsers — **system**, **audit**, **app**,
**entity**, **active sessions** — plus an AI insights summary widget at the top.
Read-only except the sessions tab (which exposes a `Revoke` action for admins).
(The `/admin/audit` route is a standalone full-page version of the audit tab.)

## Structure

```
logs/
├── page.tsx            # RSC shell (fullWidthPage, breadcrumb/title/subtitle) + <LogsClient/>
├── logs-client.tsx     # 'use client' — <AiInsightsWidget/> + 5 tab buttons; renders one of
│                       #   SystemLogBrowser / AuditLogBrowser / AppLogBrowser / EntityLogBrowser /
│                       #   SessionsBrowser, each a <DataBrowser> with its own fetch fn + columns.
│                       #   SessionsBrowser wraps an <AppDialog> for the revoke confirm step.
├── _browser-schema.tsx # SYSTEM_LOG_COLUMNS / AUDIT_LOG_COLUMNS / APP_LOG_COLUMNS / ENTITY_LOG_COLUMNS
│                       #   SESSION_LOG_COLUMNS (AUTH-005).
├── SessionsBrowser.tsx # 'use client' — DataBrowser<SessionRow> + revoke mutation hook + AppDialog.
└── AiInsightsWidget.tsx# 'use client' — useAiInsight() summary card (summary, anomalies, top modules,
                        #   date range). Returns null while loading; empty state if no insight.
```

## Conventions

- **i18n:** `useTranslations('adminLogs')` (`title`/`subtitle`/`tabs.*` / `sessions.*`) +
  `adminLogs.insights.*` for the AI widget. Not under `adminPages`.
- **Data:** `@/lib/api/logs` → `listSystemLogs` / `listAuditLogs` / `listAppLogs`
  (`SystemLogRow` / `AuditLogRow` / `AppLogRow`); `@/lib/api/admin-logs` → `useAiInsight`,
  `EntityLogRow`, `AiInsightMetadata`, `useEntityLogs`, `useSessionLog`, `useRevokeSession`,
  `SessionRow`, `SessionLogFilters`. All cursor-paginated with filters.
- **Endpoints:** `GET /api/admin/logs/{system,audit,app,entity,sessions}` and
  `GET /api/admin/logs/ai-insights`; `DELETE /api/admin/logs/sessions` (AUTH-005).
- **Server:** `system-log.service.ts` (audit + system, Casbin `log:*` read) and
  `entity-log.service.ts` (entity, `log:*` read) → `system-log.repository.ts`
  (`prisma.audit_access_log`, `prisma.system_log`, `prisma.unified_application_log`).
  Sessions: `session.service.ts` → `session.repository.ts`
  (`prisma.session` + `prisma.refresh_token` cascade).
- **DB:** `system_log`, `audit_access_log`, `unified_application_log`, `entity_audit_log`,
  `session` (AUTH-005), `refresh_token` (`apps/web/prisma/schema.prisma`).

## Notes

- No mutations in the log tabs except the **Sessions** tab. Column `header` strings in
  `_browser-schema.tsx` are static identifiers rendered by DataBrowser (same convention as
  `/admin/audit`). The revoke confirm uses the canonical `AppDialog`
  (`@/components/ui/AppDialog`) — see `apps/web/src/components/AGENTS.md`.
