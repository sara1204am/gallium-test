# Pathways module (`/admin/pathways`)

Admin CRUD for **pathways** — one of the shared org catalog entities (alongside
centers, services, activities, donation-items). A pathway is a coded, named,
toggleable catalog row used to classify beneficiary engagements (see the
`engagements-by-pathway` analytics endpoint).

## Structure

```
admin/pathways/
├── AGENTS.md                  (this file)
├── page.tsx                   # RSC shell (getTranslations) + list
├── pathways-list-client.tsx   # 'use client' — DataBrowser list
└── [id]/
    ├── page.tsx              # RSC shell
    └── pathway-detail-client.tsx  # read-only detail (name/code/status)
```

## Conventions

- **i18n:** namespace `organization.pathways` (used by `page.tsx` for `title` /
  `description`). All page-shell strings via next-intl. NOTE: the detail client and
  shared `../_org/org-columns.tsx` still hardcode English (`Status`, `Active`,
  `Loading…`, column headers) — see Don't / NEEDS-REVIEW below.
- **Client data:** API fns from `@/lib/api/organization` — `listPathways` (a
  `createListFetcher` to `/api/admin/pathways`, `listKey: 'rows'`) for the list and
  `getOrg('pathways', id)` for the detail. The generic `createOrg`/`updateOrg`/
  `deleteOrg`/`getOrg` helpers route by the `OrgEntity` discriminant. Never raw
  `fetch()`, never import `@/server/*` / `@prisma/client` in a client file.
- **Shared UI:** the list reuses `DataBrowser` (`moduleId="admin-pathways"`,
  `viewModes={['table']}`, `serverFilter`, `syncUrl`) + `ORG_COLUMNS` from
  `../_org/org-columns.tsx`. Row click → `/admin/pathways/${id}`.
- **Server:** routes `src/app/api/admin/pathways/route.ts` (GET list / POST create)
  and `[id]/route.ts` (GET / PUT / DELETE) → `withAuth` (cookie auth + CSRF via
  `x-csrf-token`) + Zod (`src/server/http/schemas/organization.ts`, `.strict()`:
  `orgCreateSchema` / `orgUpdateSchema` / `orgListQuerySchema`) →
  `pathway.service.ts` → `pathway.repository.ts`.
- **ACL:** `pathway.service.ts` enforces Casbin server-side via
  `enforce(ctx.user.roles, 'pathway:*', 'read'|'write')` — `requireRead` on
  list/get, `requireWrite` on create/update/delete (throws `ForbiddenError`,
  `*_denied`). Authorization is in the service, not just hidden in the UI; the
  routes themselves pass no `roles` to `withAuth`.
- **Code is immutable:** `code` validated by `ORG_CODE_REGEX` on create and is
  intentionally absent from `orgUpdateSchema`. Create rejects a duplicate `code`
  with `ConflictError('code_taken')`.
- **Soft delete:** DELETE is a soft delete (`softDelete: true, status: false`); the
  repository filters `softDelete: false` on every read. `updatedAt` is epoch
  seconds (legacy convention) set in the repo.

## Dependencies

- **Prisma model:** `pathway` (single model; `PathwayRow = pathway`).
- **`../_org` shared deps:** `org-columns.tsx` (`ORG_COLUMNS`). `_org` also holds
  `LinkManager.tsx` / `RequiredDocsManager.tsx`, but pathways uses neither — it has
  no child links or required-docs, just the flat catalog row.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/prisma.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Don't

- Don't add `code` to the update path — it is immutable by design.
- Don't hard-delete; always go through `softDelete`.
- Don't bypass the service ACL by querying the `pathway` model from a route.

## Open questions / NEEDS-REVIEW

- `pathway-detail-client.tsx` and `../_org/org-columns.tsx` use hardcoded English
  strings instead of `useTranslations('organization.pathways')` — violates the
  i18n rule; peer org modules share the same gap.
- Detail view is read-only (no edit/delete UI here); create/edit appears to be
  handled elsewhere or not yet wired into this route.
