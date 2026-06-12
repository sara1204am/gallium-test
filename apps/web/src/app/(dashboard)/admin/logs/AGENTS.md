# Logs module (`/admin/logs`)

Unified admin log viewer with four tabbed browsers — **system**, **audit**, **app**,
**entity** — plus an AI insights summary widget at the top. Read-only; each tab is a
`DataBrowser` over a different log source. (The `/admin/audit` route is a standalone
full-page version of the audit tab.)

## Structure

```
logs/
├── page.tsx            # RSC shell (fullWidthPage, breadcrumb/title/subtitle) + <LogsClient/>
├── logs-client.tsx     # 'use client' — <AiInsightsWidget/> + 4 tab buttons; renders one of
│                       #   SystemLogBrowser / AuditLogBrowser / AppLogBrowser / EntityLogBrowser,
│                       #   each a <DataBrowser> with its own fetch fn + columns.
├── _browser-schema.tsx # SYSTEM_LOG_COLUMNS / AUDIT_LOG_COLUMNS / APP_LOG_COLUMNS / ENTITY_LOG_COLUMNS
└── AiInsightsWidget.tsx# 'use client' — useAiInsight() summary card (summary, anomalies, top modules,
                        #   date range). Returns null while loading; empty state if no insight.
```

## Conventions

- **i18n:** `useTranslations('adminLogs')` (`title`/`subtitle`/`tabs.*`) + `adminLogs.insights.*`
  for the AI widget. Not under `adminPages`.
- **Data:** `@/lib/api/logs` → `listSystemLogs` / `listAuditLogs` / `listAppLogs`
  (`SystemLogRow` / `AuditLogRow` / `AppLogRow`); `@/lib/api/admin-logs` → `useAiInsight`,
  `EntityLogRow`, `AiInsightMetadata`, and the `useEntityLogs` query. All cursor-paginated with
  filters (userId / endpoint / statusCode / module / level / date range).
- **Endpoints:** `GET /api/admin/logs/{system,audit,app,entity}` and
  `GET /api/admin/logs/ai-insights`.
- **Server:** `system-log.service.ts` (audit + system, Casbin `log:*` read) and
  `entity-log.service.ts` (entity, `log:*` read) → `system-log.repository.ts`
  (`prisma.audit_access_log`, `prisma.system_log`, `prisma.unified_application_log`).
- **DB:** `system_log`, `audit_access_log`, `unified_application_log`, `entity_audit_log`
  (`apps/web/prisma/schema.prisma`).

## Notes

- No mutations, no modal. Column `header` strings in `_browser-schema.tsx` are static identifiers
  rendered by DataBrowser (same convention as `/admin/audit`).
