# Donation Items module (`/admin/donation-items`)

Admin CRUD for the **donation items** catalog (Casper) — the named, coded list of
donatable items (food, clothing, vouchers…) that donations reference. Each item has
a unique `code`, a `name`, and an active `status`; deletes are soft (`softDelete`).

## Structure

```
admin/donation-items/
├── AGENTS.md                          (this file)
├── page.tsx                           # RSC shell (getTranslations) + list
├── donation-items-list-client.tsx     # 'use client' — DataBrowser list
└── [id]/
    ├── page.tsx                       # RSC shell (awaits params)
    └── donation-item-detail-client.tsx  # 'use client' — read-only detail
```

Both clients are thin: the list is a `DataBrowser` wired to a shared fetcher; the
detail just loads one row and shows name/code/status. There is **no in-module
create/edit form** — the API supports POST/PUT/DELETE but no UI exercises them yet.

## Conventions

- **i18n:** namespace `donations.items` (only `title` + `description` are used, both in
  `page.tsx`). The list `DataBrowser` column labels (`Code`, `Name`, `Active`, …) come
  from `../_org/org-columns` and are **hardcoded English**, and the detail client
  hardcodes `Status` / `Active` / `Inactive` / `Loading…` — see Don't.
- **Shared `_org` deps:** this module reuses the admin org-catalog plumbing instead of
  bespoke clients:
  - `../_org/org-columns` → `ORG_COLUMNS` (`code`, `name`, `status`, `createdAt`).
  - `@/lib/api/organization` → `listDonationItems` (a `createListFetcher` over
    `/api/admin/donation-items`), `getOrg('donation-items', id)`, and the shared
    `OrgRow` type. `createOrg`/`updateOrg` exist there for the `'donation-items'`
    entity but are not called from this module.
- **Client data:** API fns from `@/lib/api/organization` only. Never raw `fetch()`,
  never import `@/server/*` / `@prisma/client` in a client file.
- **Server:** routes `src/app/api/admin/donation-items/route.ts` (GET list, POST create)
  and `[id]/route.ts` (GET, PUT, DELETE) → `withAuth` + Zod
  (`src/server/http/schemas/donation.ts` `donationItem{Create,Update}Schema`, `.strict()`;
  list query `src/server/http/schemas/organization.ts` `orgListQuerySchema`) →
  `src/server/services/donation-item.service.ts`. The service talks to Prisma
  **directly** (`ctx.prisma.donation_item`) — there is no separate repository file.
- **ACL (server-side):** the service enforces resource `donation:*` via `enforce(...)`:
  `requireRead` → `donation:* read`, `requireWrite` → `donation:* write` (create / update /
  delete), throwing `ForbiddenError('donation_read_denied' | 'donation_write_denied')`.
  Authorization is in the service, not just hidden in the UI. Create rejects a duplicate
  `code` with `ConflictError('code_taken')`; delete is soft (`softDelete: true, status: false`).

## Prisma models

- `donation_item` (`apps/web/prisma/schema.prisma`) — unique `code`, `name`, boolean
  `status`, `softDelete`, epoch `updatedAt`. Referenced by donation line items elsewhere
  (`donationItemId`, see `donationCreateSchema`).

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/prisma.md`,
`.claude/rules/react-patterns.md`, `.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Don't

- Don't import `../_org/org-columns` or `@/lib/api/organization` from outside the
  admin org-catalog modules — keep that coupling inside `admin/*`.
- Don't add hardcoded user-visible strings: the detail client and `org-columns` labels
  predate the `i18n.md` rule; new copy must go through `donations.items` (next-intl).
- Don't widen the ACL: list/read/write all gate on `donation:*` — don't introduce a
  per-route or weaker check.

## Open questions / future work

- No create/edit UI in-module despite full POST/PUT/DELETE API support.
- Detail client + `org-columns` strings are hardcoded English (not yet i18n'd).
