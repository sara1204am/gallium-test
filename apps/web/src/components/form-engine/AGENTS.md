# AGENTS.md — Form Engine components

> Form Engine is Gallium's form-authoring studio. This directory holds the React
> rewrite that replaced Form Builder v3, faithful to the Claude Design prototype
> (`tmp/form_engine/`). The front-end has four screens — **Dashboard**,
> **Workbench**, **Editor** (reached from the Workbench), and **Responses**
> (`/workbench/[id]/responses`, the admin response browser). Catalog authoring is
> NOT a screen: it lives inside the Editor as the `CatalogPicker` modal opened
> from the Basics tab of any choice field. The Services + Reviewer **back end**
> (repositories / services / API + the approve endpoint + the catalog
> repositories / services / `/api/form-engine/catalogs/*`) is intact, but their
> front-end screens were removed in the redesign.
> The runtime renderer is a sibling (`../forms`); the server side is
> `src/server/services/form-engine` + `src/server/repositories/form-engine`.

## Structure

```
components/form-engine/
├── index.ts                public barrel (hooks + shell + ui primitives)
├── form-engine.css         module-scoped design system (tokens under `.fe-scope`)
├── hooks/
│   ├── useFormEngine.ts     TanStack Query hooks + `formEngineKeys` over /api/form-engine/*
│   ├── useWorkbenchIngestProgress.ts  live analyze/translate WS progress map
│   └── useMediaQuery.ts     SSR-safe matchMedia for Workbench/Editor responsive layout
├── shell/                  section chrome (server-safe except client bits)
│   ├── SectionHeader.tsx    breadcrumb + H1 + subtitle + actions/nav slots
│   ├── FormEngineBreadcrumb.tsx
│   ├── FormEngineNav.tsx    horizontal sub-tabs (ONLY Dashboard + Workbench)
│   ├── HeaderActions.tsx    client: Docs dropdown + "Publish to runtime" button
│   ├── DocsDropdown.tsx     client: documentation shortcuts popover
│   ├── DocsModal.tsx        client: per-topic article modal launched from DocsDropdown
│   └── docs-modal/          DocsModal building blocks + per-topic `docs-content.tsx`
├── ui/                     reusable presentational primitives
│   ├── Pill                 tone'd label + optional dot (prototype atom)
│   ├── Stat                 label-over-value (optional left rule)
│   ├── BrandLogo            gradient "G" mark (accent → pink)
│   ├── Card                 themed surface card (interactive variant)
│   ├── TemplateCard         starter-schema card (icon + Pill + preview chips)
│   ├── StatusBadge / IngestPipeline
│   ├── I18nLabelEditor      per-language label editor (project languages)
│   ├── ExpressionInput      XLSForm expr field (+ extractRefs / unknownRefs)
│   └── ResizableSplitter
├── dashboard/              /admin/form-engine — project + components + templates + publish
│   ├── Dashboard.tsx        screen (overview + per-component form counts + active-forms stat)
│   ├── ProjectCard / ComponentsSection / TemplatesSection / PublishCard
│   ├── PivotStatusBadge     pivot data-source refresh-status Tag (per form)
│   ├── NewComponentDialog   useCreateComponent(); TemplatesSection → useSeedFromTemplate()
├── workbench/              /admin/form-engine/workbench — master-detail + upload
│   ├── Workbench.tsx        screen (reads ?component / ?service)
│   ├── WorkbenchList / WorkbenchDetail / UploadDropzone
│   ├── AddFormMenu          "+ Add form" dropdown (upload / blank / template)
│   ├── CreateBlankFormDialog / WorkbenchTemplateModal
├── editor/                 /admin/form-engine/editor/[formUid] — visual schema editor
│   ├── FormEngineEditor.tsx screen: toolbar over 3-pane splitter + drawers
│   ├── editor-data.ts       editor-scoped composition over useFormEngine hooks
│   ├── useFormSchema.ts     in-memory EditorElement[] mirror + debounced autosave
│   ├── field-element.ts / ai-errors.ts / group-tree.ts  helpers
│   ├── rename-refs.ts       ref-aware key rename across expressions
│   ├── preview-samples.ts   sample-value generator for the Preview drawer
│   ├── StructureTree / CenterPanel / FieldList(+Row) / TableColumnsPanel
│   ├── EditorToolbar / AddFieldModal / AiDialogs
│   ├── ExpressionBuilder    visual expr builder (Test + Apply, used by ExprField)
│   ├── ProfilesTab / ProfileConfigDialog  conditional-display profiles (drawer)
│   ├── CatalogPicker        in-editor modal (replaces the standalone Catalogs)
│   ├── catalog-picker/      CatalogPicker internals (Library/Create tabs, render preview)
│   ├── PreviewDrawer / HistoryDrawer
│   └── field-detail/        per-field detail panel (5 tabs)
│       ├── FieldDetailPanel
│       ├── BasicsTab / SettingsTab / ValidationTab / LogicTab / StyleTab
│       ├── SectionDetail / ExprField / LangRow
│       ├── field-settings.ts  per-type Settings controls registry
│       ├── AiExpressionButton / ImproveFieldButton / AIDescribePopover  (AI helpers)
│       └── i18n-bridge.ts
├── responses/             /admin/form-engine/workbench/[id]/responses — response browser
│   ├── ResponsesBrowser.tsx  screen: per-form submitted responses (admin)
│   ├── ResponseDetail / AmendmentTimeline
│   ├── AmendButton / AmendDialog   correction-with-audit flow
│   └── ExportButton / ExportDialog
└── __tests__/             cross-cutting RTL tests + test-utils
```

The dashboard/workbench/editor screen dirs each have a private `index.ts` barrel
and a co-located `<area>.css`; `responses/` is imported directly (no barrel).
Screen barrels are NOT re-exported by the top-level `index.ts` — only the shared
hooks/shell/ui are public.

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
- **Styling.** PrimeReact + PrimeIcons (`pi pi-*`) for controls, themed to the
  prototype via `.fe-scope` overrides in `form-engine.css`. The design tokens are
  ported from the Claude Design prototype: indigo accent (`--fe-accent #4f46e5`,
  `--fe-accent-soft #eef2ff`, `--fe-accent-ink #312e81`), a warm-paper background
  (`--fe-bg #f7f6f3`, `--fe-surface`, `--fe-surface-2/3`, `--fe-line[-2/-strong]`),
  ink levels (`--fe-ink` … `--fe-ink-4`), semantic colors (`--fe-good/warn/bad/info`
  + `*-soft`), radii (`--fe-radius-sm/--fe-radius/--fe-radius-lg` 6/10/14px),
  shadows (`--fe-shadow-sm/--fe-shadow/--fe-shadow-lg`), and `--fe-font-mono`.
  Everything is scoped under `.fe-scope` (applied by the route layout) so it
  never leaks into the rest of the dashboard. Use logical properties for RTL.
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

`uid` (8-hex, XOR checksum) is the stable identity. The Editor route takes
`[formUid]` but there is NO by-uid endpoint — the client resolves it to a
workbench-form id by scanning `useWorkbenchForms()` (see `editor-data.ts`).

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
