# Audit module (`/admin/audit`)

Read-only viewer for the **audit access log** — the trail of admin searches over
personal data (who searched what, how many results, from which IP). One screen, no
mutations. Distinct from `/admin/logs` (which also has an audit tab); this route is
the dedicated, full-page access-log browser.

## Structure

```
audit/
├── page.tsx                # RSC shell: <main> + <h1>/subtitle + <AuditListClient/>
├── audit-list-client.tsx   # 'use client' — wraps <DataBrowser moduleId="audit-access">,
│                           #   fetches via listAuditLogs, table-only, CSV export, syncUrl.
│                           #   Also a document-level click handler on `.bug-reporter-audit-btn`
│                           #   that prefills + opens the global bug reporter store from a row.
└── _browser-schema.tsx     # AUDIT_ACCESS_COLUMNS (time/event/userId/results/IP + bug button)
                            #   and AUDIT_FILTERS. Header strings are static English keys
                            #   (consumed by DataBrowser), NOT user-visible — see file note.
```

## Conventions

- **i18n:** page chrome uses `useTranslations('adminPages')` → `audit.metaTitle` /
  `audit.title` / `audit.subtitle`. Column headers are deliberately non-translated
  identifiers rendered by DataBrowser.
- **Data:** client calls `listAuditLogs` from `@/lib/api/logs` (`AuditLogRow`) →
  `GET /api/admin/logs/audit` (note: it reuses the **logs** API, not a `/audit` endpoint).
  Supports cursor pagination + filters `userId`/`logType`/`from`/`to`.
- **Server:** `GET /api/admin/logs/audit` → `listAuditLogsService` in
  `server/services/system-log.service.ts` (Casbin `log:*` read) →
  `system-log.repository.ts` (`prisma.audit_access_log`).
- **DB:** `audit_access_log` (model in `apps/web/prisma/schema.prisma`). Append-only.
- **Bug-reporter integration:** the row action button feeds `@/store/bug-reporter.store`
  (`setPrefillData` + open panel) — no local modal lives in this module.

## Notes

- No create/edit/detail routes, no Prisma writes, no modal of its own.
- If you need the multi-tab logs experience (system/audit/app/entity), edit `/admin/logs`
  instead; this route intentionally shows only the access log.
