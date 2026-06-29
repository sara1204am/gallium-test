# AGENTS.md — Form Engine module (route)

**Casbin resource:** `form-engine` (actions: `read` / `author` / `publish`).
**AI surfaces** are additionally gated by the `ai.form-builder-nl` capability.

The `/admin/form-engine` section is Gallium's form-authoring studio. These route
files are **thin server wrappers**: each page mounts an interactive client
component from `@/components/form-engine/*`. All section chrome (breadcrumb, H1,
subtitle, sub-nav) is provided once by `layout.tsx`.

## Structure

```
app/(dashboard)/admin/form-engine/
├── AGENTS.md                 (this file)
├── layout.tsx                section chrome + auth gate + `.fe-scope` wrapper
├── page.tsx                  Dashboard      → <Dashboard />
├── workbench/page.tsx        Workbench      → <Workbench />        (Suspense; ?component/?service)
├── workbench/[id]/responses/page.tsx  Responses → <ResponsesBrowser /> (per-form submissions)
└── editor/[formUid]/page.tsx Editor         → <FormEngineEditor /> (Suspense)
```

Catalog authoring is in-editor only: the `CatalogPicker` modal opens from the
Basics tab of any choice field. The `/api/form-engine/catalogs/*` Route Handlers
back it.

The Services + Reviewer **front-end routes were removed** in the redesign (they
weren't in the Claude Design prototype). Their back ends stay: the service API
(`app/api/form-engine/services/*`) and the workbench-form `/approve` endpoint are
untouched.

`[formUid]` is the 8-hex stable `uid` (the Workbench links to `<uid ?? id>`).
There is NO by-uid endpoint — the client resolves it to a workbench-form id by
scanning `useWorkbenchForms()`.

## Layout & auth

- `layout.tsx` renders the `Gallium / Admin / Form Engine` breadcrumb, the H1 +
  subtitle, the header actions (a "Docs" dropdown + a "Publish to runtime"
  primary button — `HeaderActions`), and the horizontal `FormEngineNav` (ONLY
  Dashboard + Workbench, per the prototype). The Editor is dynamic and reached
  from the Workbench, so it has no static tab.
- Auth = the Gallium session cookie (`ga10_token`); an unauthenticated visitor is
  redirected to `/login?next=/admin/form-engine`.
- Casbin gating of the `form-engine` resource happens in the Route Handlers
  (`app/api/form-engine/*` via `enforceFe`/`gateFeAi`), not in these pages.
- The layout imports `@/components/form-engine/form-engine.css` and wraps content
  in `.fe-scope` so the module design system stays contained.

## Routes owned (API)

Backing Route Handlers live under `app/api/form-engine/*`:
`project`, `components`, `services` (+ `/forms`), `catalogs`, `workbench-forms`
(per-form sub-routes: `/versions`, `/undo`, `/redo`, `/undo-status`, `/approve`,
`/responses`, `/data-source`, `/profile-configs`), `files`, `resolve`, `package`,
`publish`, `draft`, `submit`, `responses`, `analytics`, `templates`, `pdf`,
`export-dev-kit`, `export-jobs`, and `ai/*` (`analyze`, `translate`,
`generate-schema`, `suggest-fields`, `improve-field`, `generate-expression`,
`generate-constraint-message`, `translate-text`, `catalog-review`).

## Data flow

upload → `POST /api/form-engine/files` → analyze BullMQ job → `form-engine:analyze:*`
WS progress → Editor refines schema (autosave + versions/undo) → Publish →
runtime `form_definition` → `Ga10FormsRenderer`. See
`apps/web/src/components/form-engine/AGENTS.md` for the full picture.

## Conventions

- Pages stay thin: `export default` a small wrapper, no business logic. Screens
  reading `?searchParams` need a `<Suspense>` boundary (App Router requirement).
- All UI is client (`'use client'`); types from `@ga10/shared`; data via
  `hooks/useFormEngine.ts` (+ `editor/editor-data.ts`); i18n via
  `useTranslations('formEngine.*')`; PrimeReact + CSS vars + `pi pi-*` icons.

## Rules to follow when editing

- `.claude/rules/react-patterns.md`, `auth-acl.md`, `i18n.md`,
  `server-layer.md`, `forms-engine.md`.

## i18n key prefix

`formEngine.*` (sub-keys include `.shell`, `.nav`, `.header`, `.docs`,
`.dashboard`, `.workbench`, `.editor`, `.editor.catalogPicker`).
