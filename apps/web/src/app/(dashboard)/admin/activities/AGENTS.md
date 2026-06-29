# Activities module (`/admin/activities`)

Admin CRUD for organization **activities** — a catalog entity (code, name, icon,
color, status) in the Casper org model. Activities are linked to services/centers
elsewhere; this module is the catalog itself, presented as a read-mostly browser
plus a per-row detail view.

## Structure

```
admin/activities/
├── AGENTS.md                   (this file)
├── page.tsx                    # RSC shell (getTranslations) + list
├── activities-list-client.tsx  # 'use client' — DataBrowser list (read/navigate)
└── [id]/
    ├── page.tsx               # RSC shell, awaits params
    └── activity-detail-client.tsx  # 'use client' — read-only detail (getOrg)
```

## Entry points

- **Route:** `/admin/activities` (list) and `/admin/activities/[id]` (detail).
  Both pages set `export const dynamic = 'force-dynamic'`.
- **ACL:** the pages do **not** call `requirePermission` / `requireRole` — there is
  no page-level gate. Authorization is enforced **server-side in the service**:
  `activity.service.ts` calls `enforce(ctx.user.roles, 'activity:*', 'read')`
  (`requireRead`) on list/get and `enforce(..., 'activity:*', 'write')`
  (`requireWrite`) on create/update/delete (Casbin). API routes wrap handlers in
  `withAuth` (auth required; mutations CSRF-checked). The resource/object scope is
  `activity:*` — quote this exactly; do not assume an `admin` role.

## i18n

- The **page** (`page.tsx`) uses `getTranslations('organization.activities')` for
  `title` + `description` only.
- The **list and detail clients use NO `useTranslations`**: column headers come from
  the shared `ORG_COLUMNS` (hardcoded English labels in `../_org/org-columns.tsx`),
  and the detail client hardcodes `Status` / `Icon` / `Loading…` and an error string.
  This diverges from the project i18n rule — see NEEDS-REVIEW below.

## Public API (data path)

- **Client:** API fns from `@/lib/api/organization` — `listActivities` (a
  `createListFetcher` over `/api/admin/activities`, `listKey: 'rows'`) for the list,
  and `getOrg('activities', id)` (GET `/api/admin/activities/[id]`) for the detail.
  Both pass the shared `OrgRow` type. Never raw `fetch()`, never import `@/server/*`
  / `@prisma/client` in a client file.
- **Server:** routes `src/app/api/admin/activities/route.ts` (GET list, POST create)
  and `src/app/api/admin/activities/[id]/route.ts` (GET, PUT, DELETE) → `withAuth` +
  Zod (`src/server/http/schemas/organization.ts`: `orgListQuerySchema`,
  `orgCreateSchema`, `orgUpdateSchema`, all `.strict()`) →
  `src/server/services/activity.service.ts` →
  `src/server/repositories/activity.repository.ts`. The repository is soft-delete
  aware (`softDelete: false` filter; DELETE sets `softDelete: true` + `status: false`).
  Create enforces a unique `code` (`checkCodeExists` → `ConflictError('code_taken')`).

## Dependencies

- **Prisma model:** `activity` (see `prisma/schema.prisma`). Related models
  `service_activity`, `activity_event`, `activity_event_specialist` are owned by
  other modules, not this one.
- **`../_org` shared helpers:** imports **only** `ORG_COLUMNS` from
  `_org/org-columns.tsx`. It does **NOT** use `LinkManager` or `RequiredDocsManager`
  (the detail view here is a plain read-only `<dl>`, no link/required-docs management).

## Conventions

- List is `DataBrowser<OrgRow>` with `moduleId="admin-activities"`, `serverFilter`,
  `syncUrl`, `viewModes={['table']}`, row click → `/admin/activities/${row.id}`.
  Fetch wired via `makeFetchData` (`@/components/DataBrowser/createFetchData`).
- Detail client fetches on mount (`useEffect` + `useState`), renders code/name/status/icon.
- Server-side three layers (route → service → repository); ACL re-checked in the
  service, not just the route — never trust the client.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/prisma.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Open questions / future work

- **NEEDS-REVIEW (i18n):** the list/detail clients ship hardcoded English strings
  (`ORG_COLUMNS` labels, `Status`/`Icon`/`Loading…`, the error text) instead of
  `useTranslations`. Peer org-catalog modules share this gap; reconcile against
  `.claude/rules/i18n.md` if these screens become user-facing in non-English locales.
- The list client exposes no inline create/edit UI even though the API/service
  support POST/PUT/DELETE; activity authoring may live elsewhere or be pending.
