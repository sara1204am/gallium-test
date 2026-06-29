# Logs module (`/admin/logs`)

Unified admin log viewer with twelve tabbed browsers — **system**, **audit**, **app**,
**entity**, **active sessions**, **auth**, **dms**, **aiUsage**, **comms**, **library**,
**anonymizer**, **retention** — plus an AI insights summary widget and an
"Archive & delete by date range" tool. Read-only except the sessions tab (a `Revoke`
action) and the archive/purge tool (admins only). (The `/admin/audit` route is a
standalone full-page version of the audit tab.)

## Structure

```
logs/
├── page.tsx            # RSC shell (fullWidthPage, breadcrumb/title/subtitle) + <LogsClient/>
├── logs-client.tsx     # 'use client' — AiInsights + Archive buttons + 12 tab buttons; renders one
│                       #   <LogBrowser> per tab (System/Audit/App/Entity/Auth/Dms/AiUsage/Comms/
│                       #   Library/Anonymizer/Retention) or <SessionsBrowser>. Each browser passes its
│                       #   own columns + fetch fn + moduleId + exportFilename to <LogBrowser>.
├── LogBrowser.tsx      # 'use client' — shared wrapper: <DataBrowser> + row→<LogDetailModal> on click.
├── _browser-schema.tsx # *_LOG_COLUMNS for all 12 sources (SYSTEM/AUDIT/ENTITY/APP/SESSION/AUTH/DMS/
│                       #   AI_USAGE/COMMS/LIBRARY/ANONYMIZER/RETENTION).
├── log-sources.ts      # LOG_SOURCES map (tab key → {model, moduleId, endpoint}) + defaultArchiveName().
├── SessionsBrowser.tsx # 'use client' — DataBrowser<SessionRow> + revoke mutation hook + AppDialog.
├── LogDetailModal.tsx  # 'use client' — single-row detail view opened from any browser.
├── ArchiveListButton/Modal.tsx   # 'use client' — list existing JSON archives in S3.
├── ArchiveDeleteButton/Modal.tsx # 'use client' — archive-then-delete a date range (impact preview).
└── AiInsightsWidget.tsx# 'use client' — useAiInsight() summary card + AiInsightsButton.
```

## Conventions

- **i18n:** `useTranslations('adminLogs')` (`title`/`subtitle`/`tabs.*` / `sessions.*`) +
  `adminLogs.insights.*` for the AI widget. Not under `adminPages`.
- **Data:** `@/lib/api/logs` → `listSystemLogs` / `listAuditLogs` / `listAppLogs` /
  `listAuthLogs` / `listDmsLogs` / `listAiUsageLogs` / `listCommsLogs` / `listLibraryLogs` /
  `listAnonymizerLogs` / `listRetentionLogs` (+ their row types); `@/lib/api/admin-logs` →
  `useAiInsight`, `EntityLogRow`, `AiInsightMetadata`, `useEntityLogs`, `useSessionLog`,
  `useRevokeSession`, `SessionRow`, `SessionLogFilters`. All cursor-paginated with filters.
- **Endpoints:** `GET /api/admin/logs/{system,audit,app,entity,sessions,auth,dms,ai-usage,comms,
  library,anonymizer,retention}` and `GET /api/admin/logs/ai-insights`;
  `DELETE /api/admin/logs/sessions` (revoke); `GET /api/admin/logs/archives` (list archives);
  `POST /api/admin/logs/purge` (archive-then-delete by date range).
- **Server:** `system-log.service.ts` (audit + system, Casbin `log:*` read) and
  `entity-log.service.ts` (entity, `log:*` read) → `system-log.repository.ts`
  (`prisma.audit_access_log`, `prisma.system_log`, `prisma.unified_application_log`).
  Sessions: `session.service.ts` → `session.repository.ts`
  (`prisma.session` + `prisma.refresh_token` cascade).
- **DB:** per-source models are listed in `LOG_SOURCES` (`log-sources.ts`): `system_log`,
  `audit_access_log`, `unified_application_log`, `entity_audit_log`, `user_login_log`, `session`,
  `dms_log`, `library_log`, `comms_log`, `ai_prompt_log`, `anonymizer_log`, `retention_audit_log`
  (`apps/web/prisma/schema.prisma`).

## Notes

- No mutations in the log tabs except the **Sessions** revoke and the **Archive & delete**
  tool. Column `header` strings in `_browser-schema.tsx` are static identifiers rendered by
  DataBrowser (same convention as `/admin/audit`). The revoke confirm uses the canonical
  `AppDialog` (`@/components/ui/AppDialog`) — see `apps/web/src/components/AGENTS.md`.
- `defaultArchiveName(model, now)` produces `${model}_YYYY-MM-DD_HHMM.json` (UTC) for the
  archive feature.
