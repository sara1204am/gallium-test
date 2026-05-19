# AGENTS.md — Report Designer components

> The Report Designer is Gallium's dynamic, JasperReports-like report studio.
> It rebuilds the primitive `reports-builder` canvas (inline styles, mouse-drag,
> text/table/chart only) on the Gallium stack.
> **Status:** Shipped & integrated. RD-1 (gallery / banded canvas / palette /
> inspector / preview), RD-2 (element renderers + data-binding panels), RD-3
> (server renderer + API), RD-4 (AI suggest-layout + templates) all landed;
> the cross-area seams are wired and the primitive `reports-builder` is removed.

## Structure (current)

```
components/report-designer/
├── index.ts               public barrel
├── AGENTS.md              (this file)
├── useReportCanvas.ts     the canvas editing hook (state + typed mutators)
├── element-slots.tsx      RD-1⇄RD-2 seam: <ElementHost>,
│                          <ElementInspectorSlot> adapt onto elements/ + binding/
├── ReportDesignerClient.tsx  designer route entry — loads a definition
├── DesignerWorkspace.tsx  authoring surface — toolbar + DnD context + body
├── gallery/               (RD-1) report gallery
│   ├── ReportGallery.tsx  Reports/Templates tabs, search, create flow
│   ├── GalleryCard.tsx    one report/template card
│   └── StartReportDialog.tsx  blank / from-template / generate-with-AI
├── canvas/                (RD-1) the banded canvas
│   ├── ReportCanvasView.tsx  stacked Band[] sized to the page
│   └── CanvasElement.tsx  one positioned, draggable, resizable element
├── bands/                 (RD-1) band components
│   └── CanvasBand.tsx     a droppable band + height / repeats-over controls
├── palette/               (RD-1) element palette
│   └── ElementPalette.tsx draggable element-catalog entries
├── inspector/             (RD-1) inspector shell
│   └── ElementInspector.tsx  geometry + band assignment + RD-2 slot
├── preview/               (RD-1) live preview
│   └── PreviewPane.tsx    server-HTML preview in a sandboxed iframe
└── elements/  binding/    (RD-2 — element renderers + data-binding UI)
```

## Conventions

- **Client components.** All Report Designer UI is `'use client'` (state,
  TanStack Query, @dnd-kit). The route files (`app/(dashboard)/reports-builder/*`)
  are thin server wrappers.
- **Types** come from `@ga10/shared` (`types/report-canvas`,
  `schemas/report-canvas`) — `ReportCanvas`, `Band`, `ReportElement`,
  `DataBinding`, `Variable`, `Expression`, `ColumnMeta`. Never redefine them.
  The bound-value element is `ReportFieldElement` (NOT `FieldElement` — that is
  Form Engine's).
- **Data** flows through `@/lib/api/report-definition.ts` (CRUD) and
  `@/lib/api/report-designer.ts` (data sources / templates / preview / AI).
  Components call those via TanStack Query — never `fetch` directly.
- **Canvas state** is held by `useReportCanvas()` — a pure state hook with
  typed mutators. The designer wires its result to the save mutation.
- **i18n.** All visible text via `useTranslations('reportDesigner.*')`. Keys
  live under `reportDesigner` in `apps/web/messages/*.json`.
- **Styling.** Tailwind v4 utility classes + CSS variables (`--color-*`,
  `--radius`). Use logical properties (`ms-`/`me-`/`ps-`/`pe-`, `-start`/`-end`)
  for RTL safety. PrimeReact + PrimeIcons (`pi pi-*`) for controls.
- **Drag-and-drop** uses `@dnd-kit` (one DnD library across the app — same as
  the Form Engine editor). The single `DndContext` lives in `DesignerWorkspace`
  so the palette draggables and the band droppables share it.

## RD-1 ⇄ RD-2 seam (`element-slots.tsx`)

RD-1 owns the canvas/inspector chrome; RD-2 owns the element renderers
(`elements/`) and the element-specific property + data-binding panels
(`binding/`). `element-slots.tsx` is the adapter between them:

- `<ElementHost element canvas columnsBySource selected mode />` — maps the
  RD-1 canvas props onto `elements/ElementHost.tsx`'s renderer dispatcher.
- `<ElementInspectorSlot element canvas columnsBySource availableReports
  onChange />` — maps the RD-1 inspector props onto `binding/ElementInspector.tsx`.
  `onChange` takes a `Partial<ReportElement>` of the same union member (`type`
  is never patched).

RD-1's call sites (`canvas/CanvasElement.tsx`, `inspector/ElementInspector.tsx`)
import only from `element-slots.tsx`, so the seam can change without touching them.

## Server endpoints

The designer talks to the report API via `@/lib/api/report-designer.ts`
(`/api/reports/data-sources`, `/api/reports/templates`,
`/api/reports/definitions/[id]/preview` POST, `/api/reports/ai/suggest-layout`)
and `@/lib/api/report-definition.ts` (definition CRUD + publish). Each client
function degrades to a `ReportCanvas`-schema-valid mock if its endpoint fails,
so the designer stays usable offline and under transient errors.

## Test plan

- RTL component tests in `__tests__/` — palette, canvas + `useReportCanvas`,
  gallery card, inspector shell. Shared harness: `__tests__/test-utils.tsx`.
- Storybook: `src/stories/ReportDesigner.stories.tsx`.
- E2E (UX-TEST): gallery → start blank/template/AI → drag → bind → preview →
  save → publish.

## Open questions / future work

- Static image **upload** is wired: `POST /api/reports/assets` stores the file
  and `GET /api/reports/assets/[key]` serves it (`elements/asset-url.ts`).
  `onUploadImage` (`lib/api/report-designer.ts` → `uploadReportAsset`) is
  threaded `DesignerWorkspace → inspector → element-slots → ImageSourceEditor`;
  the manual MinIO-key input remains the fallback when no transport is passed.
- `elements/expression-stub.ts` is a deliberately lightweight design-canvas
  evaluator; the live preview and PDF use the full `@ga10/shared` evaluator
  (with variable scope) via `server/reports/definition.renderer.ts`.
