# AGENTS.md — Form Engine components

> Form Engine is Gallium's form-authoring studio. It **supersedes Form Builder v3** — the v3 `FormBuilderEditor.tsx` / `BlockEditor.tsx` were removed.
> This directory holds the React rewrite of the Casper Alpine `form-engine-ui` (behavioural spec only — write idiomatic React).
> **Status:** integrated. All areas (workbench, editor, field-detail, catalogs, services, reviewer, xlsform, preview, command-palette) are wired to the live `/api/form-engine/*` Route Handlers.

## Structure

```
components/form-engine/
├── index.ts                  public barrel
├── hooks/
│   └── useFormEngine.ts       TanStack Query hooks over /api/form-engine/*
├── workbench/                 dashboard + workbench master-detail
│   ├── ProjectDashboard.tsx   singleton project + component grid
│   ├── PublishPanel.tsx       dashboard publish-to-runtime action + summary
│   ├── WorkbenchClient.tsx    workbench screen (list + detail + upload)
│   ├── WorkbenchFormList.tsx  form list — search / sort / status
│   ├── WorkbenchDetail.tsx    per-form detail pane (links to the editor)
│   ├── ComponentDetail.tsx    component info + common fields + services
│   ├── IngestPipeline.tsx     upload → analyze → ready → approved tracker
│   └── FormStatusBadge.tsx    lifecycle-status pill
├── upload/                    source-document upload + AI trigger
│   ├── SourceFileUpload.tsx   drag-and-drop → MinIO → workbench form
│   └── AnalyzeTrigger.tsx     enqueue the AI ingest worker job
├── editor/                    visual schema editor (field list, drag-reorder)
│   ├── FormEngineEditor.tsx   editor shell + version history
│   ├── editor-data.ts         TanStack Query hooks for the editor surface
│   └── mock-data.ts           Storybook-only fixtures
├── field-detail/              per-field detail panel (validators, i18n, QA)
├── catalogs/                  shared multilingual choice-list editor
├── services/                  service editor + N:N form-assignment matrix
├── reviewer/                  field-by-field reviewer walkthrough
├── xlsform/                   XLSForm import / export (SheetJS)
├── preview/                   web / template preview
└── command-palette/           Cmd-K palette
```

## Conventions

- **Client components.** All Form Engine UI is `'use client'` (state, TanStack Query). Route files (`app/(dashboard)/admin/form-engine/*`) are thin server wrappers.
- **Auth = Gallium session cookie.** No bespoke token (Casper `fe-auth.js` is dropped). `app/(dashboard)/admin/form-engine/layout.tsx` redirects unauthenticated visitors; Route Handlers Casbin-gate the `form-engine` resource (`read` / `author` / `publish`).
- **Types** come from `@ga10/shared` (`types/form-engine`, `schemas/form-engine`) — `WorkbenchForm`, `FormEngineComponent`, `FieldElement`, etc. Never redefine them.
- **Data** flows through `hooks/useFormEngine.ts` (and `editor/editor-data.ts`) → `@/lib/api/form-engine.ts` → `/api/form-engine/*`. Add new hooks there; do not call `fetch` from components.
- **Project languages** come from `GET /api/form-engine/project` (`useProjectOverview()`), not a hardcoded list.
- **i18n.** All visible text via `useTranslations('formEngine.*')`. Keys live under `formEngine` in `apps/web/messages/*.json`.
- **Styling.** Inline `React.CSSProperties` with CSS variables (`--color-*`, `--radius`) + logical properties for RTL safety. PrimeReact + PrimeIcons for controls/icons.

## Data flow (upload → publish)

`SourceFileUpload` → `POST /files` (MinIO) + `POST /workbench-forms` → `analyzeWorkbenchForm()` → `POST /ai/analyze` (worker job, progress over `ws`) → editor refines the schema (`PUT /workbench-forms/:id` autosave + `POST .../versions` snapshots) → `PublishPanel` (on the dashboard) → `usePublishPackage()` → `POST /publish` applies the package to the runtime tables → `Ga10FormsRenderer` renders it.

## Rules to follow when editing

- `.claude/rules/react-patterns.md`, `forms-engine.md`, `i18n.md`, `testing.md`.

## Tests

- RTL component tests in `__tests__/` (`// @vitest-environment jsdom` per file — the repo vitest default is `node`).
- `__tests__/test-utils.tsx` provides `renderWithProviders` (NextIntl + QueryClient) and schema-validated mock factories.
- Storybook stories in `apps/web/src/stories/FormEngine*.stories.tsx`.

## Deferred / follow-up

- Reviewer-questions inbox (PLAN SD-4, P4) — reviewer mode ships; the questions inbox does not.
- `qa` block persistence — the per-field FORM_QA_RULES `qa` block is editor-local; it is not part of the FE-0 `LeafField` wire shape.
- Icons use PrimeReact `primeicons` (`pi pi-*`) — the single icon system across the app. `IconPicker` offers a curated `pi-*` set; widening to the full primeicons catalog is a follow-up.
- Catalog "used-as" badge — needs a workbench-form field-scan usage cache.
