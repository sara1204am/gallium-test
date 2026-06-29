# AGENTS.md — Reports components

> Client UI for the **reports module**: the visual **Report Designer** (canvas studio), the report **wizard**, datasource **data-builder**, **marketplace**, **subscription** + **broadcasting**, the generated-report **viewer**, and the public signature **verify** page.
> Server side lives in `apps/web/src/server/reports/` (see its `AGENTS.md`). Shared types/schemas live in `@ga10/shared`.

## Structure

```
components/reports/
├── ReportsHubHelp.tsx     reports-hub contextual guide dialog
├── ReportsTableShell.tsx  shared DataTable chrome for the list pages
├── LazyTemplateThumbnail.tsx  list thumbnail (lazy page-0 elements)
├── format-version.ts      display-only template version formatting
├── designer/              the visual Report Designer (canvas studio)
│   │                      entry: DesignerWorkspace; CommandPalette (Ctrl+K),
│   │                      DesignerOnboarding, KeyboardShortcutsModal
│   ├── canvas/            ReportCanvas (page frame, grid, guides, marquee) +
│   │                      CanvasElementHost (per-element select / drag / resize)
│   ├── elements/          per-type renderers + ElementRenderer (router) +
│   │                      elementConfig.ts (palette catalog: type, icon, defaults)
│   ├── palette/           ComponentPalette — draggable element catalog
│   ├── properties/        PropertiesPanel — tabbed inspector (Position/Style/Data/
│   │                      Element); Style tab is text-only; ShapeInspector for shapes
│   ├── toolbar/           DesignerToolbar (align/layers dropdowns, zoom, page,
│   │                      undo/redo) + HeaderFooterPresetButton
│   ├── AiAssistantDrawer  Side AI panel (prompt + visual proposal preview:
│   │                      LivePreviewPanel + before/after toggle + changed-element
│   │                      highlight + AiProposalSummary + impact gating + history)
│   ├── copilot/           NL canvas editing helpers (AiProposalSummary, canvas-ops) +
│   │                      document-import (attach chip, error banner, review modal,
│   │                      DocumentPreviewOverlay, useDocumentImport)
│   ├── layers/            LayersPanel — element tree + z-order
│   ├── lineage/           DataLineagePanel — datasource → element bindings
│   ├── lint/              LintPanel — pre-publish issues (from `lintCanvas`)
│   ├── preview/           LivePreviewPanel
│   └── presets/           header/footer + layout preset builders
├── data-builder/          datasource / query builder UI
├── wizard/                report-creation wizard (+ shared/)
├── marketplace/           publish / import templates
├── subscription/          scheduled-report subscriptions (+ controls/)
├── broadcasting/          bulk broadcast UI
├── viewer/                generated-report viewer
├── signature/             inline signing UI (pad / typed / pdf.js preview)
└── verify/                public PKI signature-verification UI
```

## Conventions

- **Client components.** All reports UI is `'use client'` (state, refs, drag-and-drop). The `app/(dashboard)/reports/*` route files are thin server wrappers.
- **Canvas model.** A template is a `CanvasState` (pages → positioned elements) from `@ga10/shared` (`types/reports.ts`). Each element has `type`, `x/y/w/h`, `style?`, `props`. The interactive canvas is `designer/canvas/ReportCanvas.tsx` (dnd-kit); designer + export both work on `CanvasState`. Never redefine these types.
- **State.** The designer runs on the `useReportCanvas` reducer (`@/hooks/useReportCanvas`). Components **dispatch** actions (`ADD_ELEMENT`, `UPDATE_ELEMENT`, `MOVE/RESIZE_ELEMENT`, `ALIGN_ELEMENTS`, `CHANGE_Z_ORDER`, `REPLACE_CANVAS`, `UNDO`/`REDO`, …); they never mutate canvas state directly. History (undo/redo) is built in.
- **Data / mutations.** Fetch through the route handlers; every mutation sends `x-csrf-token` via `getCsrfToken()` from `@/lib/api/client`. Don't bypass CSRF.
- **i18n.** All visible text via `useTranslations('reports.*')`. Keys live under `reports` in `apps/web/messages/*.json` (all 7 locales).
- **Styling.** Inline `React.CSSProperties` with CSS variables (`--color-*`) + PrimeReact / PrimeIcons. Overlays/modals use PrimeReact `OverlayPanel` / `Dialog`.

## Data flows

**Designer edit:** user action → `dispatch(...)` → `useReportCanvas` → autosave → `POST /api/reports/templates/:id` (canvasJson). Render/preview → `POST /api/reports/generate` → worker `report-generate.job` (engine → PKI sign → S3).

**Document import (AI):** `AiAssistantDrawer` attach → `POST /api/reports/ai/import-document`
→ image/PDF recognize **synchronously** (vision in web) **or** DOCX → async worker (LibreOffice→PDF, progress over `ws`) → `POST .../recognize-converted`
→ `DocumentImportReviewPanel` (modal: block list + `DocumentPreviewOverlay` bbox drag/resize + bindings)
→ optional `POST .../refine` (AI) → `POST .../generate` → `REPLACE_CANVAS` (replace) or open the new template.
The shared artifact is a `RecognizedSpec`; a deterministic server mapper turns it into the canvas. See `server/reports/AGENTS.md`.

## Shapes

One **Shape** palette item. The variant (`rectangle | ellipse | triangle | line | band`) plus fill / border / **rotation** are chosen in `ShapeInspector` (no Position/Style/Data/Element tabs) and stored in `element.props.shape` / `props.rotation` + `element.style`. Rendered by `ElementRenderer` (`case 'shape'`) and mirrored in the export HTML renderer. AI document-import recognizes shape kind + rotation.

## Rules to follow when editing

- `.claude/rules/react-patterns.md`, `i18n.md`, `testing.md`, `prompts-confirmation.md`.
- AI calls are server-side only and §19-compliant (provider-policy, `ai_prompt_log`, Zod-validated) — UI never calls a model directly.

## Tests

- RTL component tests co-located as `*.test.tsx` (`// @vitest-environment jsdom` per file). Query by role/label/text; `userEvent` for interactions.
- Pure helpers (e.g. `elementConfig`, `useDocumentImport`) have plain unit tests.

## Deferred / follow-up

- F5 hardening of document-import: virus-scan wired (image/PDF inline in the import-document route, DOCX inline in the worker processor — see `src/server/scan/AGENTS.md`); `file_infected` → `reports.docImport.errInfected` in all 7 locales; rate-limits tuned (AI calls share `reports:ai:import` 25/h, deterministic `generate` on its own `reports:ai:import:generate` 40/h so the final step can't be starved); Playwright e2e spec added (`e2e/reports-document-import.spec.ts`, route-mocked) — a live run against the docker stack + seed is the only F5 item left to confirm manually.
- Shape kinds beyond the current five; per-element rotation is shape-only (not yet on text/image/table).
- Binding input in the review panel is uncontrolled (won't reflect refine-changed bindings).
