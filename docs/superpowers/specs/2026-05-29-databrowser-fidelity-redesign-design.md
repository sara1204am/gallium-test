# DataBrowser — Fidelity Redesign + Modular Refactor

**Date:** 2026-05-29
**Component:** `apps/web/src/components/DataBrowser`
**Source of truth (visual/UX):** `tmp/databrowser/DataBrowser.html` + `db-*.jsx` prototype (rendered in `tmp/databrowser/screenshots/databrowser-preview.png`)
**Strategic guide:** `tmp/databrowser/databrowser-improvement-plan.md`

---

## 1. Goal

Bring the existing Gallium-10 DataBrowser into faithful visual/UX alignment with the approved
prototype, while:

1. **Preserving the current public API** (`Props<R>`) so the 6+ consumers (dms, admin/logs,
   admin/users, admin/offices, admin/audit, admin/bug-reports) keep working with no changes.
2. **Refactoring the 1987-line `DataBrowser.tsx` monolith** into focused modules.
3. **Filling gaps** where the current implementation diverges from the prototype.

This is **not** a from-scratch rebuild. The current component already implements most features
(filter groups, density, grouping, summary row, highlight rules, bulk edit, PDF export, AI panel,
settings dropdown, mobile overflow, expandable rows). The work is fidelity + structure + gaps.

### Non-goals (explicitly out of scope)

- The prototype's **AppLayout sidebar + topbar** — those belong to the app shell, not DataBrowser
  (improvement-plan §9).
- The **"Simulate state" widget** — QA-only scaffolding (improvement-plan §11). Excluded.
- **Introducing PrimeReact for the table.** Per improvement-plan §14.2 ("No usar PrimeReact
  DataTable"), the table stays a custom Tailwind implementation. The prototype's `PR*` wrappers are
  prototype-only; we reproduce the *design*, not the dependency.
- New backend AI endpoints beyond what exists. AI stays scoped to `module: 'beneficiary'`.
- Changing the `fetchData` cursor-pagination contract or the `onFetch`-style generic API from
  `CLAUDE.md` (that handoff targets a different Vite/React-Router stack and is not adopted).

---

## 2. Constraints (project rules)

- All user-visible strings go through `useTranslations('dataBrowser')`. No hardcoded text.
- No `any` types (existing `Row = Record<string, any>` alias is the one sanctioned exception).
- `'use client'` stays on the interactive component; server-only imports stay out.
- Stable list keys; memoize derived rows with `useMemo`.
- Tailwind + existing design tokens (`var(--color-*)` bridge already present). No new visual
  language.

---

## 3. Approach — refactor-first, then fidelity (approved: Approach A)

1. **Phase 0 — Behavior-preserving extraction.** Split the monolith into modules with **no behavior
   change**. After this phase the app renders identically and all consumers compile. This is a pure
   move + wiring step, reviewable on its own.
2. **Phase 1..N — Fidelity passes** module-by-module against the prototype, plus gap-fill.
3. **Final — Screenshot-diff pass.** Run the app, screenshot the beneficiary browser, compare to
   `databrowser-preview.png`, enumerate and close remaining pixel deltas.

Execution may be carried out as a single continuous subagent pass (per recorded user preference for
large rebuilds), but the phase boundaries above define the review checkpoints.

---

## 4. Target architecture

`index.ts` keeps exporting `DataBrowser` and the same public types — **the barrel is the only
import surface for consumers and does not change shape** (additive only).

```
components/DataBrowser/
  DataBrowser.tsx              orchestrator: composes hooks + pieces, owns no view markup beyond layout
  types.ts                     public types — additive changes only
  index.ts                     unchanged exports (DataBrowser, useSmartUndo, useSavedViews,
                               exportToCsv, ColumnDef, BrowserColumn, … , AiFieldDescriptor)

  hooks/
    useDataBrowserState.ts     all useState/refs + panel/dropdown visibility + persistence
    useDerivedRows.ts          useMemo: search → filterGroups → sort (client post-filter)
    useKeyboardShortcuts.ts    ⌘K (AI), Escape (close overlays), ⌘C (copy selected as TSV)
    useSavedViews.ts           (existing — unchanged)
    useVirtualRows.ts          (existing — density-aware row height)
    useRecordNavigator.ts      (existing)
    useSmartUndo.ts            (existing)
    useOnlineStatus.ts         (existing)

  toolbar/
    Toolbar.tsx                desktop start/end groups + mobile overflow switch
    SearchBox.tsx              icon-left input, clear ×, Escape clears
    ViewModeToggle.tsx         table / card / kanban segmented control
    DensityToggle.tsx          compact / normal / comfortable segmented control
    GroupByMenu.tsx            dropdown fed by groupByOptions
    BrowserSettings.tsx        cog dropdown: scroll mode + summary/footer/auto-refresh toggles
    ExportMenu.tsx             CSV / Excel / PDF dropdown
    SavedViewsMenu.tsx         apply / save / delete views

  filters/
    FilterBuilder.tsx          (move existing) multi-group AND/OR modal + "Suggest with AI"
    ActiveFilterChips.tsx      chips below toolbar (AND blue / OR purple) + Edit + Clear all

  table/
    TableView.tsx              table shell, sticky header, grouping, infinite scroll, skeletons
    CellContent.tsx            default renderers by type + inline edit + renderCell escape hatch
    ExpandedDetail.tsx         field grid; override via renderExpandedRow
    ContextMenu.tsx            right-click menu (shared markup with dot menu) + "Explain with AI"
    SummaryRow.tsx             sticky bottom aggregate row

  views/
    CardView.tsx               renamed from DataBrowserCard (keep internal export name stable)
    KanbanView.tsx             renamed from DataBrowserKanban

  panels/
    AiPanel.tsx                moved from DataBrowserAiPanel (keeps AiFieldDescriptor export)
    ColumnsPanel.tsx           visibility + pin + reset
    BulkEditDialog.tsx         field + value + preview + progress

  exportCsv.ts  exportXlsx.ts  exportPdf.ts   (unchanged)
```

**Compatibility note:** `DataBrowserAiPanel.tsx` currently exports `AiFieldDescriptor`, referenced by
the `ai` prop type. Re-export `AiFieldDescriptor` from `panels/AiPanel.tsx` and keep it surfaced
through `index.ts` so nothing that types `ai.fields` breaks. Existing filenames may be re-exported
from their new locations during Phase 0 if a clean rename risks a missed reference.

---

## 5. Public API — preserved, additive only

The `Props<R extends Row>` interface (DataBrowser.tsx:91) is kept verbatim. No props removed or
renamed. Anything new is optional with a safe default. Confirmed: **no consumer passes
`rowDensity` / `defaultRowDensity`**, so the density union may be aligned (see §6.1) without
breaking callers.

Already-present props that the fidelity work targets: `quickFilterPresets`, `defaultRowDensity`,
`rowDensity`, `renderExpandedRow`, `enableGrouping`, `groupBy`, `groupByOptions`, `summaryRow`,
`highlightRules`, `enableBulkEdit`, `enablePdfExport`, `ai`, `subToolbar`, `viewModes`,
`kanbanGroupBy`, `onUpdate`, `syncUrl`.

---

## 6. Decisions baked in (no further input needed)

### 6.1 Density naming
Prototype: `compact / normal / comfortable` → 32 / 48 / 64 px row heights, paddings
`4px 10px` / `9px 14px` / `14px 16px`. Current type is `compact / comfortable / spacious`.
**Decision:** change the `RowDensity` union to `'compact' | 'normal' | 'comfortable'` (safe — no
consumer references it) and map to the three prototype heights in both the table and
`useVirtualRows`.

### 6.2 Theme toggle
Wire the toolbar sun/moon button to the app's existing global theme mechanism rather than
component-local `theme` state. If no global hook is exposed, fall back to current behavior and note
it for follow-up.

### 6.3 Status / highlight palette
Adopt the prototype's exact tokens:
- Status dots/severity: active `#16a34a`, inactive `#9ca3af`, pending `#d97706`, suspended `#dc2626`.
- Highlight: left `inset 3px 0 0 <color>` box-shadow + 4%-alpha background tint, colors
  red/amber/green/blue/purple per `db-table.jsx`. First matching rule wins. These are generic and
  driven by `highlightRules` from the consumer (status mapping is beneficiary-schema concern, lives
  in the consumer's `_browser-schema`, not the component).

### 6.4 Summary row
Generic: driven by `summaryRow: boolean | SummaryConfig<R>`. When `true`, compute count/active/avg
heuristics only for known numeric/status columns; otherwise render only configured columns. The
prototype's "25 total / 18 active / avg 18.x" is the beneficiary instance of this generic behavior.

### 6.5 Column drag-to-reorder
The prototype's ColumnsPanel shows the drag handle as **decorative** ("Drag to reorder (coming
soon)"). **Decision:** keep the handle decorative in this pass — visibility + pin-left + reset only.
Full `@dnd-kit` reordering (improvement-plan §7.2) is deferred to a later iteration to avoid adding
the dependency and the keyboard-DnD a11y surface within a fidelity pass. This matches the prototype
exactly.

---

## 7. Fidelity checklist (prototype → component deltas to verify/close)

Drawn from `db-main.jsx`, `db-table.jsx`, `db-card-kanban.jsx`, `db-filter-builder.jsx`,
`db-panels.jsx`. Each item is verified against the running app in the final screenshot-diff pass.

**Header & toolbar**
- Header: title + `N shown · {total} total · N filters active`; primary `New …` button right-aligned.
- Desktop toolbar start: Search (icon-left, clear ×, Escape clears) · Filters (badge + active=blue) ·
  Columns · divider · ViewModeToggle (active=primary fill) · DensityToggle (active=primary tint) ·
  Refresh · Settings cog.
- Desktop toolbar end: GroupBy (active=blue) · `Σ` summary toggle · divider · Views · Export · AI
  (active=blue) · divider · footer chevron · theme toggle.
- Mobile (`< 640px`): full-width search + Filters badge + `…` overflow (Columns, AI, Export
  CSV/Excel/PDF, Refresh, Toggle theme).

**Filters**
- ActiveFilterChips below toolbar: AND `#eff6ff/#1e40af/#bfdbfe`, OR `#f5f3ff/#5b21b6/#ddd6fe`;
  Edit + Clear all.
- FilterBuilder modal (≈580px): per-group AND/OR pill toggle, "Group N — match all/any",
  field/op/value rows, remove buttons, "+ Add condition", "Suggest with AI" when ≥2 conditions,
  footer Clear all / Cancel / Apply. Ops: contains, not_contains, eq, neq, gt, lt, gte, lte.

**Table**
- Columns: checkbox 42px + expand chevron 30px + data cols + actions 44px.
- Sticky header (`top:0`); pinned columns `position:sticky; left:42px`.
- Row heights/paddings per density (§6.1); cell ellipsis + title tooltip.
- Highlight (§6.3); hover = surface tint; selection = `rgba(37,99,235,0.05)`.
- Inline edit: dashed underline affordance, select/text inline, Enter commits, Escape cancels;
  keyboard-accessible (`tabIndex`, Enter/F2 start).
- Grouping: collapsible group header rows (`surface-raised`), label + count chip + chevron.
- Summary row sticky `bottom:0`.
- Dot menu + context menu share accessible markup (`role=menu/menuitem`, focus mgmt, Escape, arrows)
  and both end with "Explain with AI" (beneficiary AI only).
- Expanded row: field grid via `ExpandedDetail` / `renderExpandedRow`.
- Loading: indeterminate bar over table. Error: visible banner/alert even with cached rows + Retry.
- Empty: inbox icon + message (+ Retry on error).
- Infinite scroll: threshold 120px, shimmer skeleton rows; pagination alternative with
  rows-per-page [25,50,100,200].

**Card / Kanban**
- CardView: avatar initials (status-derived color), name+email truncated, status tag + Office/Grade/
  Gender rows, actions footer; focusable (`role=button`, Enter/Space), hover/selected border+shadow.
- KanbanView: 4 status lanes (active/inactive/pending/suspended) with colored headers + count badges,
  compact cards, actions menu; `minWidth:640px` horizontal scroll; list/listitem roles.

**Panels**
- AiPanel: intent input + Filter/Summary/Columns/Sort actions with spinners, green summary box,
  preset cards (label + confidence % + chips), data-quality + anomaly tags, skeleton/spinner states.
- ColumnsPanel: per-column visibility toggle + pin-left + Reset defaults; drag handle decorative
  ("coming soon"), per §6.5.
- BulkEditDialog: editable-field select → value input/select → "Will set X = Y on N rows" preview →
  Apply with progress (calls `onUpdate` per selected row) → success → close.
- ExportMenu / SavedViewsMenu / BrowserSettings dropdowns per `db-panels.jsx` / `db-main.jsx`.

**A11y & shortcuts** (improvement-plan §9, CLAUDE.md §10)
- `<caption class="sr-only">`, `aria-sort` on sortable headers, `aria-busy` during refetch,
  `role=status` for loading, `role=alert` for errors, focus ring on interactive controls.
- ⌘K toggles AI, Escape closes overlays, ⌘C copies selected rows as TSV (not when focus in
  input/textarea/select/contenteditable).

---

## 8. Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| Refactor regresses wired behavior | Phase 0 is a pure move verified by typecheck + running the app before any fidelity change. |
| Density union change breaks a caller | Verified no consumer references the prop; barrel type stays exported. |
| Visual drift from prototype | Final screenshot-diff pass against `databrowser-preview.png`. |
| AI markup leaks beneficiary specifics into generic component | Status/summary/AI specifics stay in consumer `_browser-schema` + `ai` prop; component stays generic. |
| Large diff hard to review | Phase boundaries (extract → fidelity → diff) are the checkpoints. |

---

## 9. Definition of done

- All 6+ consumers compile and render unchanged against the preserved `Props<R>` API.
- `DataBrowser.tsx` is an orchestrator; view/toolbar/filter/panel logic lives in the module folders.
- The beneficiary browser visually matches `databrowser-preview.png` (toolbar, table, summary,
  chips, states) within the screenshot-diff pass.
- Loading/error/empty states are visible and actionable; error shows even with cached rows.
- Keyboard: table, cards, menus, inline edit usable; ⌘K / Escape / ⌘C wired.
- CSV/XLSX/PDF respect visible columns + active filters.
- No hardcoded user-facing strings; no new `any`.
```
