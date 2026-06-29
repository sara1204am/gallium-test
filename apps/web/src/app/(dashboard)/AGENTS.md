# AGENTS.md — apps/web/src/app/(dashboard)

Staff dashboard route group. Every authenticated staff-facing screen lives here:
the operational modules (`beneficiaries`, `address-book`, `dms`, `library`,
`insights`, `reports`, `log-hours`, `notifications`, `sync`, `validations`,
`consent`, `welcome`, `inbox`, `ai`, `settings`) and the whole `admin/*` console
(offices, users, catalogs, form-engine, translations, logs, queues, plus the
Casper-domain consoles: centers, activities, pathways, indicators,
measurement-scales, services, etc.). The portal
counterpart for beneficiaries is `(portal)` — never mix the two surfaces.

## Layout

```
(dashboard)/
├── layout.tsx           wraps everything in <AppShell>; renders the @modal slot
├── page.tsx             home — cookie presence check → <DashboardClient/>
├── error.tsx            route-group error boundary
├── @modal/              parallel-route slot for intercepting modals (see below)
│   ├── default.tsx      returns null (empty slot)
│   └── (.)admin/…       interceptors that overlay an admin route as a modal
├── _home/               home dashboard internals (components/ + hooks/)
├── <module>/            one dir per module — see the standard tree below
└── admin/<module>/      admin console modules, same patterns
```

### Standard module tree (follow this when adding a module)

```
<module>/
├── page.tsx                    Server Component — header + <ModuleListClient/>
├── <module>-list-client.tsx    'use client' — DataBrowser wiring (fetch/bulk/row actions)
├── _browser-schema.tsx         column + filter definitions for the DataBrowser
├── new/page.tsx                full-page create fallback
├── @modal/                     optional — intercepting create/edit modals
│   ├── default.tsx
│   └── (.)new/page.tsx
└── [id]/
    ├── page.tsx                detail orchestrator (tabbed workspace)
    ├── edit/page.tsx           full-page edit fallback
    └── tabs/                   one component per detail tab
```

`beneficiaries/` is the reference implementation; `address-book/` is the
lighter variant (single `@modal/(.)new` + a `layout.tsx`). Clone whichever
matches the shape you need.

## Conventions

- **Server Components by default.** `page.tsx` is a Server Component: it reads
  translations via `getTranslations(...)`, fetches initial data through a
  service (never `fetch('/api/...')` from an RSC — that bypasses auth context),
  and renders a thin `'use client'` list/detail client. Add `'use client'`
  only where state/effects/handlers are needed (`*-list-client.tsx`, tabs).
- **Lists use `DataBrowser`.** The list client wires `@/components/DataBrowser`
  with `makeFetchData` + the `_browser-schema` columns/filters and declares
  `RowAction` / `BulkAction` / `SummaryConfig`. Don't hand-roll tables.
- **Modals are intercepting routes.** The `@modal` parallel slot (declared in
  `layout.tsx`) renders `(.)…` interceptors as an overlay on soft navigation;
  a hard refresh / deep link falls through to the full-page `new/` or
  `[id]/edit/` fallback. `@modal/default.tsx` must return `null`. Wrap modal
  bodies in a `ModalFormShell` / `FormModalShell`. Use the
  `convert-form-to-modal` skill rather than improvising the slot wiring.
- **Office scope is enforced server-side.** Reads/writes are office-scoped in
  the service/repository layer (`scope.officeIds`), not in the page. A
  cross-tenant id returns 404, never 403. Pages never apply scope themselves.
- **CSRF on mutations.** Client mutations echo the `ga10_csrf` cookie as the
  `X-CSRF-Token` header (see `beneficiary-list-client.tsx`'s `getCsrf()`),
  because `withAuth` enforces double-submit CSRF for POST/PUT/PATCH/DELETE.
- **All strings via `useTranslations()`** (client) / `getTranslations()`
  (server). No hardcoded user-visible text. List/detail copy lives under
  `dashboardPages.*` / `adminPages.*`; add keys to all locales in `messages/*`.

## Related rules

- `.claude/rules/react-patterns.md` — Server-Components-first, co-location, RHF+Zod forms.
- `.claude/rules/i18n.md` — translation key conventions for every visible string.
- `.claude/rules/auth-acl.md` / `.claude/rules/security.md` — CSRF, office scope, ACL.
- `.claude/rules/server-layer.md` — the Controller→Service→Repository split the pages call into.

## Related skills

- `new-module` — scaffold a single-entity module end-to-end (DB→API→pages→nav→i18n→ACL).
- `new-composite-module` — parent + 1-N child module, cloned from `beneficiaries`.
- `new-page` — add one route to the App Router.
- `convert-form-to-modal` — turn a `new/` or `edit/` page into the `@modal` intercepting pattern.
- `new-module-agents-md` / `document-module` — generate or refresh a module's AGENTS.md.

## Don't

- Don't put business logic in `page.tsx` or a list/detail client — it belongs in
  `src/server/services/*`. Pages parse params and render; clients wire UI.
- Don't call Prisma or apply office-scope from a page; go through the service layer.
- Don't `fetch('/api/...')` from a Server Component — call the service directly.
- Don't hand-roll list tables, modal overlays, or loading state when DataBrowser,
  the `@modal` slot, and `loading.tsx`/`error.tsx` already cover them.
- Don't hardcode user-visible strings or skip locales.
- Don't render portal UI here, or import `(portal)` components / `--g-*`-vs-portal
  theme tokens across the boundary — staff and portal surfaces stay separate.
