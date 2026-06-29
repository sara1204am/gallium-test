# Retention module (`/admin/retention`)

Admin UI for **data-retention policies** — define "purge rows from log table X older than N days". Lists policies, lets an admin create one, toggle enabled/disabled, and delete. Shows each policy's last purge run (deleted count + timestamp). The actual purging is done by a scheduled job, not by this UI.

## Structure

```
retention/
├── page.tsx               # RSC shell: breadcrumb + title/subtitle (adminPages.retention.*) + <RetentionClient/>
└── retention-client.tsx   # 'use client' — owns EVERYTHING:
                           #   policy cards (label/model/enabled toggle/delete + lastRun meta), inline
                           #   <CreatePolicyForm> (model select / label / retainDays), native confirm() on delete.
```

**No AppDialog / modal.** Create is an inline form toggled via `showCreate`; delete uses the browser `confirm()`. Plain `useState`, no RHF. Small admin utility.

## Backend

- This module has **no dedicated service/repository** — the route handlers hold the logic and call Prisma directly.
- Routes (`src/app/api/admin/retention/`):
  - `GET /api/admin/retention` — list policies + each one's latest run.
  - `POST /api/admin/retention` — create (`{ model, label, days, action:'delete', enabled }`).
  - `PATCH /api/admin/retention/[id]` — toggle `enabled`.
  - `DELETE /api/admin/retention/[id]`.
- Gated in-handler (`ForbiddenError` otherwise): `GET` allows `super_admin` or `admin`; all mutations (`POST` create, `PATCH`, `DELETE`) are **`super_admin` only**. Mutations require CSRF.
- Prisma models: `retention_policy` and `retention_audit_log` (purge run history, queried via `findFirst` orderBy `ranAt`).
- `model` is constrained to a fixed `SUPPORTED_MODELS` enum, duplicated in both the client and the route: `comms_log`, `audit_access_log`, `entity_audit_log`, `ai_prompt_log`, `dms_log`, `retention_audit_log`. Keep the two lists in sync.

## Conventions

- **i18n:** `useTranslations('adminPages')`, keys under `retention.*` (`title`/`subtitle`/`form.*`/`purgeAfter`/`lastRun`/`neverRun`/`newPolicy`/errors).
