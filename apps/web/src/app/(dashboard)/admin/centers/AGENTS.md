# Centers module (`/admin/centers`)

Admin CRUD for organizational **centers** (Casper migration). A center is a named,
coded org unit; its detail page manages the links from a center to the **services**
it offers and the **offices** it belongs to, plus the **required documents** for that
center. Linking/required-docs UI is shared with the sibling `/admin/services` module
via `_org/` helpers.

## Structure

```
admin/centers/
├── AGENTS.md                   (this file)
├── page.tsx                    # RSC shell (getTranslations) + list
├── centers-list-client.tsx     # 'use client' — DataBrowser list, row → detail
└── [id]/
    ├── page.tsx               # RSC shell, awaits params
    └── center-detail-client.tsx  # detail header + link/required-doc managers
```

Shared `_org/` dependencies (one dir up, owned elsewhere — do not edit here):

- `_org/org-columns.tsx` — `ORG_COLUMNS` (code / name / status / createdAt) for the list.
- `_org/LinkManager.tsx` — generic attach/toggle/detach UI; used twice on the detail
  page: `kind="services"` (center→service, `targetField="serviceId"`) and
  `kind="offices"` (center→office, `targetField="officeId"`).
- `_org/RequiredDocsManager.tsx` — attach/toggle/detach required document types for the
  center (`parent="centers"`).

## Entry points

- **Route:** `/admin/centers` (list) and `/admin/centers/[id]` (detail). Both pages set
  `export const dynamic = 'force-dynamic'`.
- **List → detail:** `centers-list-client.tsx` renders `DataBrowser` (`moduleId="admin-centers"`,
  `serverFilter`, `syncUrl`, table-only) and navigates on row click.
- **ACL (server-enforced):** the API routes use `withAuth`; the **services** enforce
  Casbin per operation. `center.service.ts` calls `enforce(roles, 'center:*', 'read'|'write')`
  (`requireRead` / `requireWrite`). `org-link.service.ts` enforces `center:*` for both the
  center→service and center→office link operations; `required-doc.service.ts` maps
  `parent='center'` → `center:*` (`resourceFor`). Authorization is server-side, not just
  hidden in the UI.

## i18n

- Namespace `organization.centers` — `page.tsx` uses `getTranslations('organization.centers')`
  for `title` / `description`. Keys live under `organization.centers` in `messages/*.json`.
- The detail client and `_org/` managers currently render some hardcoded English labels
  ("Services", "Offices", "Required documents", "Add", "Loading…"); see Don't.

## Public API (client → server)

Client data goes through `@/lib/api/organization` (and `@/lib/api/docs-hours` for required
docs) — never raw `fetch()`, never import `@/server/*` / `@prisma/client` in a client file.

- List/CRUD: `listCenters`, `getOrg('centers', id)`, `createOrg`/`updateOrg`/`deleteOrg('centers', …)`
  → `/api/admin/centers` + `/api/admin/centers/[id]`.
- Links: `listLinks`/`attachLink`/`toggleLink`/`detachLink('centers', id, 'services'|'offices', …)`
  → `/api/admin/centers/[id]/{services,offices}` (+ `/[linkId]`, `/order`).
- Required docs: `listRequiredDocs`/`attachRequiredDoc`/`toggleRequiredDoc`/`detachRequiredDoc('centers', …)`
  → `/api/admin/centers/[id]/required-docs` (+ `/[linkId]`, `/order`).
- Read-only picker: `/api/admin/centers/[id]/activities` (center→service→activity join).

Routes → `withAuth` + Zod (`src/server/http/schemas/organization.ts`,
`schemas/docs-hours.ts`) → services (`center.service.ts`, `org-link.service.ts`,
`required-doc.service.ts`, `org-picker.service.ts`) → repositories
(`center.repository.ts`, …). Delete is a **soft delete** (`softDelete: true`); link
detach is soft-delete via toggle-off.

## Dependencies

- **Prisma models:** `center` (the entity), `center_service` (center↔service link),
  `office_center` (center↔office link), `center_required_doc` (required-doc link).
- **Shared UI:** `_org/{LinkManager,RequiredDocsManager,org-columns}` and
  `@/components/DataBrowser`.

## Conventions

- Server Components by default; `'use client'` only on the two `*-client.tsx` files.
- All center/link/required-doc data flows through `@/lib/api/*` typed wrappers.
- ACL strings are exact: `center:*` for centers and both of its link kinds; the same
  `_org` helpers used by `/admin/services` enforce `service:*` when `parent='services'`.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/prisma.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Don't

- Don't edit `_org/*` from here — it is shared with `/admin/services`; change it there
  with both consumers in mind.
- Don't add raw `fetch()` or import `@/server/*` / `@prisma/client` into a client file.
- Don't add new center-detail link kinds without a matching `org-link.service.ts` ACL check.

## Open questions / future work

- The detail client and `_org/` managers render hardcoded English labels instead of
  going through `useTranslations()` — they should be migrated to `organization.centers`.
