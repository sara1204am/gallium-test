# Services module (`/admin/services`)

Admin CRUD for the national catalog of program **services** (Casper organization
domain). A service is a code/name catalog entry; its detail page manages the
service→**activity** links and the service's **required documents**, both via the
shared `../_org` helpers.

## Structure

```
admin/services/
├── AGENTS.md                  (this file)
├── page.tsx                   # RSC shell (getTranslations) + list
├── services-list-client.tsx   # 'use client' — DataBrowser list
└── [id]/
    ├── page.tsx              # RSC shell (awaits params.id)
    └── service-detail-client.tsx  # detail + activity links + required docs

shared `../_org` deps consumed here:
  ../_org/org-columns.tsx     # ORG_COLUMNS — list columns (code/name/status/createdAt)
  ../_org/LinkManager.tsx     # service→activity attach/toggle/detach
  ../_org/RequiredDocsManager.tsx  # required-doc attach/toggle/detach
```

## Entry points

- Route `/admin/services` → `page.tsx` → `ServicesListClient` (DataBrowser,
  `moduleId="admin-services"`, table-only, row click → `/admin/services/{id}`).
- Route `/admin/services/{id}` → `[id]/page.tsx` → `ServiceDetailClient`.
- **ACL:** API routes wrap with `withAuth`; authorization is enforced **server-side**
  in the service layer (not in the page). `service.service.ts` calls
  `enforce(roles, 'service:*', 'read'|'write')` (Casbin) — read for GET, write for
  POST/PUT/DELETE. The detail managers route through `org-link.service.ts`
  (`service:*` for service→activity) and `required-doc.service.ts`
  (`resourceFor('service') === 'service:*'`).

## i18n

- **Namespace:** `organization.services` (`page.tsx` → `getTranslations`, keys
  `title` / `description`; field labels under `organization.services.fields`).
- The list columns (`ORG_COLUMNS`) and the `LinkManager` / `RequiredDocsManager`
  labels are currently **hardcoded English** (see Don't / NEEDS-REVIEW), not yet
  routed through next-intl.

## Public API (client data fns)

- List/detail/CRUD: `@/lib/api/organization` — `listServices`, `getOrg('services', id)`,
  `createOrg`/`updateOrg`/`deleteOrg('services', …)`, and the link fns
  `listLinks`/`attachLink`/`toggleLink`/`detachLink('services', id, 'activities', …)`.
- Required docs: `@/lib/api/docs-hours` — `listRequiredDocs`/`attachRequiredDoc`/
  `toggleRequiredDoc`/`detachRequiredDoc('services', id, …)` (used by `RequiredDocsManager`).
- Never raw `fetch()`, never import `@/server/*` / `@prisma/client` in a client file.

## Server data path

- Routes `src/app/api/admin/services/*` (`route.ts` GET list / POST create;
  `[id]/route.ts` GET / PUT / DELETE), plus `[id]/activities/*` and
  `[id]/required-docs/*` (each with `/[linkId]` and `/order`).
- `withAuth` + Zod (`src/server/http/schemas/organization.ts` for the entity and
  links; `src/server/http/schemas/docs-hours.ts` for required docs) →
  `service.service.ts` → `service.repository.ts`. Links go through
  `org-link.service.ts`; required docs through `required-doc.service.ts`.
- Repository filters `softDelete: false`; DELETE is a **soft delete**
  (`softDelete: true, status: false`).

## Dependencies (Prisma models + _org)

- **Prisma:** `service` (the catalog row), `service_activity` (service→activity
  link), `service_required_doc` (required-doc link), `center_service` (read by
  `repo.summary` for the center count). Note: the catalog `service` model is
  **distinct from** `src/server/services/*` (the controller→service→repository
  infra layer) — the module here is data, not code structure.
- **_org helpers:** `ORG_COLUMNS` (list), `LinkManager` (`parent="services"`,
  `kind="activities"`, `targetField="activityId"`), `RequiredDocsManager`
  (`parent="services"`). The same helpers are reused by `/admin/centers`.

## Conventions

- RSC shell + thin `'use client'` child (state/effects/event handlers only).
- Detail data via `getOrg('services', id)` in a `useEffect`; list via DataBrowser
  `makeFetchData` over `listServices`.
- Server-side authorization is the source of truth — UI hiding is not a substitute.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/prisma.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Don't

- Don't import `@/server/*` or `@prisma/client` from the `'use client'` files.
- Don't hand-roll the link/required-doc UI — reuse the `../_org` managers.
- Don't add new user-visible strings as hardcoded text; they belong under
  `organization.services` (see NEEDS-REVIEW).

## Open questions / future work

- NEEDS-REVIEW: `ServiceDetailClient`, `LinkManager`, `RequiredDocsManager`, and
  `ORG_COLUMNS` use hardcoded English labels ("Activities", "Required documents",
  "Loading…", column headers) instead of `useTranslations` — an i18n gap shared
  with the sibling `_org`-based `/admin/centers` module.
