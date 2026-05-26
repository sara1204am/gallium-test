# AGENTS.md — Form Engine components

> Form Engine is Gallium's form-authoring studio. This directory holds the React
> rewrite that replaced Form Builder v3. All UI for the six authoring screens
> (Dashboard, Workbench, Editor, Reviewer, Catalogs, Services) lives here.
> The runtime renderer is a sibling (`../forms`); the server side is
> `src/server/services/form-engine` + `src/server/repositories/form-engine`.

## Structure

```
components/form-engine/
├── index.ts                public barrel (hooks + shell + ui primitives)
├── form-engine.css         module-scoped design system (tokens under `.fe-scope`)
├── hooks/
│   ├── useFormEngine.ts     TanStack Query hooks + `formEngineKeys` over /api/form-engine/*
│   └── useWorkbenchIngestProgress.ts  live analyze/translate WS progress map
├── shell/                  section chrome (server-safe except FormEngineNav)
│   ├── SectionHeader.tsx    breadcrumb + H1 + subtitle + actions/nav slots
│   ├── FormEngineBreadcrumb.tsx
│   └── FormEngineNav.tsx    horizontal sub-tabs (Dashboard/Workbench/Catalogs/Services)
├── ui/                     reusable presentational primitives
│   ├── StatusBadge / IngestPipeline / MasterDetail
│   ├── I18nLabelEditor      per-language label editor (project languages)
│   ├── ExpressionInput      XLSForm expr field (+ extractRefs / unknownRefs)
│   └── ResizableSplitter
├── dashboard/              /admin/form-engine — project overview + publish
│   ├── Dashboard.tsx        screen
│   ├── ProjectCard / ComponentsSection / PublishCard
├── workbench/              /admin/form-engine/workbench — master-detail + upload
│   ├── Workbench.tsx        screen (reads ?component / ?service)
│   ├── WorkbenchList / WorkbenchDetail / UploadDropzone
├── editor/                 /admin/form-engine/editor/[formUid] — visual schema editor
│   ├── FormEngineEditor.tsx screen: toolbar over 3-pane splitter + drawers
│   ├── editor-data.ts       editor-scoped composition over useFormEngine hooks
│   ├── useFormSchema.ts     in-memory EditorElement[] mirror + debounced autosave
│   ├── field-element.ts / qa-coverage.ts / ai-errors.ts  helpers
│   ├── StructureTree / CenterPanel / FieldList(+Row) / TableColumnsPanel
│   ├── EditorToolbar / AddFieldMenu / AiDialogs
│   ├── PreviewDrawer / HistoryDrawer
│   └── field-detail/        per-field detail panel
│       ├── FieldDetailPanel / BasicsTab / ValidationTab / PdfTab
│       ├── SectionDetail / QaCoveragePanel
│       ├── AiExpressionButton / ImproveFieldButton  (AI helpers)
│       └── i18n-bridge.ts
├── reviewer/               /admin/form-engine/reviewer/[formUid] — guided review
│   ├── Reviewer.tsx / ReviewerFieldCard.tsx / field-types.ts
├── catalogs/              /admin/form-engine/catalogs — multilingual choice lists
│   ├── Catalogs.tsx (screen) / CatalogList / CatalogOptionEditor / CatalogDialog
│   └── usage.ts            catalog "used-as" computation
├── services/             /admin/form-engine/services — service + N:N form matrix
│   ├── Services.tsx (screen) / ServiceList / ServiceFormMatrix
│   └── ServiceDialog / AssignFormsDialog
└── __tests__/             cross-cutting RTL tests + test-utils
```

Each screen dir has its own `index.ts` barrel (private to its route) and a
co-located `<area>.css`. Screen barrels are NOT re-exported by the top-level
`index.ts` — only the shared hooks/shell/ui are public.

## Conventions

- **Client components.** Every interactive file is `'use client'` (state +
  TanStack Query). The exceptions are the server-safe shell primitives
  (`SectionHeader`, `FormEngineBreadcrumb`) which render `next/link` only.
- **Types** come from `@ga10/shared` (`FieldElement`, `LeafField`,
  `WorkbenchForm`, WS event types, etc.). Never redefine wire shapes.
- **Data** flows through `hooks/useFormEngine.ts` (and `editor/editor-data.ts`)
  → `@/lib/api/form-engine` → `/api/form-engine/*`. Add new hooks there; do not
  call `fetch` from components. Query keys live in `formEngineKeys`.
- **Project languages** come from `useProjectOverview()`, not a hardcoded list.
- **i18n.** All visible text via `useTranslations('formEngine.*')`. Keys live
  under `formEngine` in `apps/web/messages/*.json`.
- **Styling.** PrimeReact + PrimeIcons (`pi pi-*`) for controls; CSS variables
  (`--color-*`, `--radius`, local `--fe-*` tokens) + logical properties for RTL.
  Module styles are scoped under `.fe-scope` (applied by the route layout) so
  they never leak into the rest of the dashboard.
- **AI gating.** AI buttons are shown/disabled per the `ai.form-builder-nl`
  capability via `useFormEngineAiEnabled()` / `useAICapabilities()`.

## Data flow (upload → publish → runtime)

1. `UploadDropzone` → `useUploadFile()` → `POST /api/form-engine/files` (MinIO),
   which creates the owning workbench form server-side.
2. `useAnalyzeWorkbenchForm()` → `POST /api/form-engine/ai/analyze` enqueues a
   BullMQ job (`form-engine-analyze`). The worker extracts the document, calls
   the LLM, validates, and writes back `schema` / `status` / detected metadata.
3. Live progress streams over the `form-engine:analyze:*` WS events, consumed by
   `useWorkbenchIngestProgress`. A 3s poll in `useWorkbenchForms` is the
   self-healing fallback while any form is `analyzing`.
4. The **Editor** refines the schema: `useFormSchema` keeps an in-memory
   `EditorElement[]` mirror and debounces a full-schema autosave
   (`PUT /workbench-forms/:id`). Versions (`POST .../versions` + restore) and
   per-field undo/redo are server-authoritative — after each mutation the fresh
   form re-seeds the working copy.
5. The **Dashboard** `PublishCard` → `usePublishPackage()` → `POST /publish`
   builds the active component's package and applies it in one transaction to the
   runtime tables (`form_definition`, catalogs, `translation`).
6. `Ga10FormsRenderer` (`../forms`) renders the published runtime form.

## Identity & resolution

`uid` (8-hex, XOR checksum) is the stable identity. The Editor/Reviewer routes
take `[formUid]` but there is NO by-uid endpoint — the client resolves it to a
workbench-form id by scanning `useWorkbenchForms()` (see `editor-data.ts` /
`Reviewer.tsx`).

## Rules to follow when editing

- `.claude/rules/react-patterns.md`, `forms-engine.md`, `i18n.md`, `testing.md`.

## Tests

- RTL component tests co-located (`*.test.tsx`) and cross-cutting ones in
  `__tests__/`. Add `// @vitest-environment jsdom` per file — the repo vitest
  default is `node`. `__tests__/test-utils.tsx` provides `renderWithProviders`
  (NextIntl + QueryClient) and schema-validated mock factories.

```
pnpm --filter @ga10/web test -- src/components/form-engine
```
