# DataBrowser Fidelity Redesign + Modular Refactor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the DataBrowser to the approved prototype (`tmp/databrowser/DataBrowser.html` + `db-*.jsx`, screenshot `databrowser-preview.png`) while preserving the public `Props<R>` API and splitting the 1987-line monolith into focused modules.

**Architecture:** Refactor-first (Approach A). **Phase 0** carves `DataBrowser.tsx` into module folders with zero behavior change — this is **strictly sequential** (one file, shared state). **Phase 1** fans out parallel subagents, each owning ONE disjoint folder, doing visual fidelity against the prototype. **Phase 2** is sequential integration + screenshot-diff + e2e by the coordinator.

**Tech Stack:** Next.js 15 (App Router) · React 18 · TypeScript · next-intl · TanStack Query (`useInfiniteQuery`) · Tailwind 4 + `var(--color-*)` token bridge · Vitest + Testing Library · Playwright · Biome. **Custom Tailwind table — NOT PrimeReact** (prototype `PR*` wrappers are reference only).

**Spec:** `docs/superpowers/specs/2026-05-29-databrowser-fidelity-redesign-design.md`

---

## Parallel execution model (READ FIRST)

- **Workspace:** main workspace, feature branch off `dev`. **Do NOT use `isolation: worktree`** — it forks `master` and would drop today's `dev` DataBrowser work.
- **Concurrency safety:** Parallel subagents (Phase 1) each edit ONLY their assigned folder. `DataBrowser.tsx`, `types.ts`, `index.ts`, and `hooks/` are **FROZEN** during fan-out. Parallel agents **do NOT run `git`** and **do NOT start the dev server** (port 3650 is single-bind). They verify with `tsc --noEmit` + `biome check` on their files and return a summary. The coordinator commits after each batch.
- **While Phase 1 agents run, the human must not run git operations in this workspace** (concurrent git ops silently wipe parallel agents' uncommitted edits).
- **Prop contracts are frozen at Phase 0.** A Phase 1 agent that believes it needs a new prop on its component must NOT change `DataBrowser.tsx` — it returns the requested contract change in its summary; the coordinator applies it in Phase 2.

---

## File structure (end state)

```
components/DataBrowser/
  DataBrowser.tsx              orchestrator (FROZEN during Phase 1)
  types.ts                     public types (FROZEN during Phase 1)
  index.ts                     barrel (FROZEN during Phase 1)
  hooks/
    useDataBrowserState.ts     (Phase 0)
    useDerivedRows.ts          (Phase 0, pure + unit-tested)
    useKeyboardShortcuts.ts    (Phase 0)
    clipboardTsv.ts            (Phase 0, pure + unit-tested)
    useSavedViews.ts useVirtualRows.ts useRecordNavigator.ts useSmartUndo.ts useOnlineStatus.ts (existing, moved)
  toolbar/  Toolbar SearchBox ViewModeToggle DensityToggle GroupByMenu BrowserSettings ExportMenu SavedViewsMenu   ← Agent A
  filters/  FilterBuilder ActiveFilterChips                                                                         ← Agent B
  table/    TableView CellContent ExpandedDetail ContextMenu SummaryRow                                             ← Agent C
  views/    CardView KanbanView                                                                                     ← Agent D
  panels/   AiPanel ColumnsPanel BulkEditDialog                                                                     ← Agent E
  exportCsv.ts exportXlsx.ts exportPdf.ts   (unchanged)
```

---

## PHASE 0 — Behavior-preserving extraction (SEQUENTIAL, one continuous pass)

Goal: identical rendered behavior, all consumers compile, monolith split into modules. No visual changes yet.

### Task 0.1: Branch and baseline

**Files:** none (git only)

- [ ] **Step 1: Commit current working-tree WIP onto a feature branch**

```bash
cd /home/abel/Documents/tutator-dev/gallium/gallium-10
git checkout -b feat/databrowser-fidelity
git add apps/web/src/components/DataBrowser apps/web/e2e/beneficiaries.spec.ts apps/web/e2e/translation-manager.spec.ts
git commit -m "chore(databrowser): snapshot WIP before fidelity refactor"
```

- [ ] **Step 2: Verify clean baseline**

Run: `pnpm --filter @ga10/web typecheck`
Expected: PASS (0 errors). If it fails, fix pre-existing errors before refactoring.

Run: `pnpm --filter @ga10/web lint`
Expected: PASS or only pre-existing warnings.

### Task 0.2: Align `RowDensity` union (spec §6.1)

**Files:**
- Modify: `apps/web/src/components/DataBrowser/types.ts:4`
- Modify: `apps/web/src/components/DataBrowser/DataBrowser.tsx` (default + density→height map)
- Modify: `apps/web/src/components/DataBrowser/useVirtualRows.ts`

- [ ] **Step 1: Change the union**

In `types.ts`:
```ts
export type RowDensity = 'compact' | 'normal' | 'comfortable';
```

- [ ] **Step 2: Update the height/padding map and default**

In `DataBrowser.tsx`, set `defaultRowDensity = 'normal'` and the density→height map to `compact:32, normal:48, comfortable:64` (paddings `4px 10px` / `9px 14px` / `14px 16px`). In `useVirtualRows.ts` make `VIRTUAL_ROW_HEIGHT` resolve from the same map.

- [ ] **Step 3: Find any leftover references to old names**

Run: `grep -rn "spacious" apps/web/src`
Expected: no matches remain in DataBrowser. Fix any.

- [ ] **Step 4: Verify**

Run: `pnpm --filter @ga10/web typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/DataBrowser
git commit -m "refactor(databrowser): align RowDensity to compact/normal/comfortable"
```

### Task 0.3: Move standalone components into folders (pure move)

**Files:**
- Create: `views/CardView.tsx` (from `DataBrowserCard.tsx`), `views/KanbanView.tsx` (from `DataBrowserKanban.tsx`)
- Create: `panels/AiPanel.tsx` (from `DataBrowserAiPanel.tsx`), `filters/FilterBuilder.tsx` (from `FilterBuilder.tsx`)
- Modify: `DataBrowser.tsx` imports, `index.ts` (re-export `AiFieldDescriptor` from new path)

- [ ] **Step 1: git-move the files**

```bash
cd apps/web/src/components/DataBrowser
mkdir -p views panels filters table toolbar hooks
git mv DataBrowserCard.tsx views/CardView.tsx
git mv DataBrowserKanban.tsx views/KanbanView.tsx
git mv DataBrowserAiPanel.tsx panels/AiPanel.tsx
git mv FilterBuilder.tsx filters/FilterBuilder.tsx
git mv useSavedViews.ts useVirtualRows.ts useRecordNavigator.ts useSmartUndo.ts useOnlineStatus.ts hooks/
```

- [ ] **Step 2: Rename exports to match new filenames**

Rename `export function DataBrowserCard` → `CardView`, `DataBrowserKanban` → `KanbanView`. Keep `AiPanel`'s exported `AiFieldDescriptor` and `FilterBuilder` export names. Update internal type/prop interface names if they referenced the old component name.

- [ ] **Step 3: Fix all import paths**

Update `DataBrowser.tsx` imports (`./DataBrowserCard` → `./views/CardView`, etc.) and `index.ts` (`./useSavedViews` → `./hooks/useSavedViews`, AiFieldDescriptor re-export from `./panels/AiPanel`). Update relative imports inside the moved files (`./types` → `../types`, `./useVirtualRows` → `../hooks/useVirtualRows`, etc.).

- [ ] **Step 4: Verify nothing else imports the old paths**

Run: `grep -rn "DataBrowserCard\|DataBrowserKanban\|DataBrowserAiPanel\|DataBrowser/FilterBuilder\|DataBrowser/useSavedViews" apps/web/src`
Expected: only the new internal paths. Fix stragglers.

- [ ] **Step 5: Verify**

Run: `pnpm --filter @ga10/web typecheck && pnpm --filter @ga10/web lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A apps/web/src/components/DataBrowser
git commit -m "refactor(databrowser): move card/kanban/ai/filter/hooks into module folders"
```

### Task 0.4: Extract pure derived-rows logic into a tested hook

**Files:**
- Create: `hooks/useDerivedRows.ts`
- Create: `hooks/useDerivedRows.test.ts`
- Modify: `DataBrowser.tsx` (use the hook; remove the inline `applyFilterGroups`/sort `useMemo` body)

- [ ] **Step 1: Write the failing test**

`hooks/useDerivedRows.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { applyDerived } from './useDerivedRows';
import type { FilterGroup, Row } from '../types';

const rows: Row[] = [
  { id: '1', name: 'Ana', age: 18, status: 'active' },
  { id: '2', name: 'Beto', age: 25, status: 'pending' },
  { id: '3', name: 'Cira', age: 30, status: 'active' },
];
const g = (op: string, field: string, value: string): FilterGroup => ({
  id: 'g', operator: 'AND', conditions: [{ id: 'c', field, op: op as never, value }],
});

describe('applyDerived', () => {
  it('search matches any field case-insensitively', () => {
    expect(applyDerived(rows, 'ana', [], undefined).map(r => r.id)).toEqual(['1']);
  });
  it('gte/lte operate numerically', () => {
    expect(applyDerived(rows, '', [g('gte', 'age', '25')], undefined).map(r => r.id)).toEqual(['2', '3']);
    expect(applyDerived(rows, '', [g('lte', 'age', '18')], undefined).map(r => r.id)).toEqual(['1']);
  });
  it('eq/neq compare as strings', () => {
    expect(applyDerived(rows, '', [g('eq', 'status', 'active')], undefined).map(r => r.id)).toEqual(['1', '3']);
    expect(applyDerived(rows, '', [g('neq', 'status', 'active')], undefined).map(r => r.id)).toEqual(['2']);
  });
  it('sort asc/desc with numeric awareness', () => {
    expect(applyDerived(rows, '', [], { field: 'age', dir: 'desc' }).map(r => r.id)).toEqual(['3', '2', '1']);
  });
});
```

- [ ] **Step 2: Run it, expect failure**

Run: `pnpm --filter @ga10/web test -- useDerivedRows`
Expected: FAIL ("applyDerived is not a function" / module not found).

- [ ] **Step 3: Implement `applyDerived` + `useDerivedRows`**

Move the existing `ordinalCompare`/`applyFilterGroups` logic from `DataBrowser.tsx` into `hooks/useDerivedRows.ts` as an exported pure `applyDerived(rows, search, filterGroups, sort)` plus a `useDerivedRows(...)` wrapper that wraps it in `useMemo`. Keep behavior identical to the current inline implementation (string eq/neq/contains, numeric-aware gt/lt/gte/lte, localeCompare sort).

- [ ] **Step 4: Run tests, expect pass**

Run: `pnpm --filter @ga10/web test -- useDerivedRows`
Expected: PASS (4 tests).

- [ ] **Step 5: Wire the hook into DataBrowser.tsx and verify typecheck**

Run: `pnpm --filter @ga10/web typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/DataBrowser/hooks/useDerivedRows.ts apps/web/src/components/DataBrowser/hooks/useDerivedRows.test.ts apps/web/src/components/DataBrowser/DataBrowser.tsx
git commit -m "refactor(databrowser): extract tested useDerivedRows hook"
```

### Task 0.5: Extract clipboard-TSV + keyboard-shortcuts hooks

**Files:**
- Create: `hooks/clipboardTsv.ts`, `hooks/clipboardTsv.test.ts`, `hooks/useKeyboardShortcuts.ts`
- Modify: `DataBrowser.tsx`

- [ ] **Step 1: Write the failing test for the TSV builder**

`hooks/clipboardTsv.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { rowsToTsv } from './clipboardTsv';
import type { BrowserColumn, Row } from '../types';

const cols = [{ key: 'name', header: 'Name' }, { key: 'age', header: 'Age' }] as BrowserColumn[];
const rows: Row[] = [{ id: '1', name: 'Ana', age: 18 }, { id: '2', name: 'B\to', age: 25 }];

describe('rowsToTsv', () => {
  it('emits header row then tab-separated values', () => {
    expect(rowsToTsv(rows, cols)).toBe('Name\tAge\nAna\t18\nB o\t25');
  });
});
```
(Tabs inside values are replaced with a space so columns stay aligned.)

- [ ] **Step 2: Run it, expect failure**

Run: `pnpm --filter @ga10/web test -- clipboardTsv`
Expected: FAIL.

- [ ] **Step 3: Implement `rowsToTsv`**

`hooks/clipboardTsv.ts`: build header from visible columns' `header`, then each row's `String(get(row, col.key) ?? '')` with `\t`→` ` and `\n`→` ` sanitization, join cells by `\t`, rows by `\n`.

- [ ] **Step 4: Run tests, expect pass**

Run: `pnpm --filter @ga10/web test -- clipboardTsv`
Expected: PASS.

- [ ] **Step 5: Extract `useKeyboardShortcuts`**

Move the existing ⌘K / Escape / ⌘C `keydown` effect from `DataBrowser.tsx` into `hooks/useKeyboardShortcuts.ts({ onToggleAi, onCloseOverlays, onCopySelected, hasSelection })`. ⌘C must early-return when `document.activeElement` tag is INPUT/TEXTAREA/SELECT or `isContentEditable`. Wire `onCopySelected` to write `rowsToTsv(selectedRows, visibleColumns)` to `navigator.clipboard` and fire the existing toast.

- [ ] **Step 6: Verify**

Run: `pnpm --filter @ga10/web typecheck && pnpm --filter @ga10/web test -- clipboardTsv`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/components/DataBrowser/hooks apps/web/src/components/DataBrowser/DataBrowser.tsx
git commit -m "refactor(databrowser): extract clipboardTsv + useKeyboardShortcuts"
```

### Task 0.6: Extract table/ presentational pieces (pure move of existing markup)

**Files:**
- Create: `table/CellContent.tsx`, `table/ExpandedDetail.tsx`, `table/ContextMenu.tsx`, `table/SummaryRow.tsx`, `table/TableView.tsx`
- Modify: `DataBrowser.tsx` (render `<TableView ... />`, passing current props)

- [ ] **Step 1: Carve out each piece with its current markup unchanged**

Cut the existing table markup from `DataBrowser.tsx` into these components. The current `CellContentProps` interface at `DataBrowser.tsx:1721` is the seed for `table/CellContent.tsx`. Define explicit props interfaces; pass every callback/state the markup currently closes over (selection, expand, edit, highlight, density, grouping, loading/error, infinite-scroll handlers). **No markup or class changes** — this is a move.

- [ ] **Step 2: Verify behavior unchanged**

Run: `pnpm --filter @ga10/web typecheck && pnpm --filter @ga10/web lint`
Expected: PASS.

- [ ] **Step 3: Manual smoke (coordinator only)**

Run: `pnpm dev:web` then open `http://localhost:3650` → a page using DataBrowser (e.g. admin/users). Confirm table renders, sort/expand/inline-edit/selection still work. Stop the server.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/DataBrowser
git commit -m "refactor(databrowser): extract table/ subcomponents (no behavior change)"
```

### Task 0.7: Extract toolbar/, filters/ActiveFilterChips, panels/ColumnsPanel + BulkEditDialog, hooks/useDataBrowserState

**Files:**
- Create: `toolbar/{Toolbar,SearchBox,ViewModeToggle,DensityToggle,GroupByMenu,BrowserSettings,ExportMenu,SavedViewsMenu}.tsx`
- Create: `filters/ActiveFilterChips.tsx`, `panels/ColumnsPanel.tsx`, `panels/BulkEditDialog.tsx`
- Create: `hooks/useDataBrowserState.ts`
- Modify: `DataBrowser.tsx` (becomes the orchestrator)

- [ ] **Step 1: Extract the toolbar + dropdown markup** currently inline in `DataBrowser.tsx` into the `toolbar/` components, passing state/handlers as props. `Toolbar.tsx` composes start/end groups + mobile overflow.

- [ ] **Step 2: Extract `ActiveFilterChips`, `ColumnsPanel`, `BulkEditDialog`** from their current inline markup.

- [ ] **Step 3: Extract `useDataBrowserState`** — move the `useState`/`useRef`/visibility-toggle declarations and small setters into the hook; return them as a typed object. `DataBrowser.tsx` consumes the hook and wires pieces together. Keep `fetchData`/`useInfiniteQuery` wiring in `DataBrowser.tsx`.

- [ ] **Step 4: Verify**

Run: `pnpm --filter @ga10/web typecheck && pnpm --filter @ga10/web lint`
Expected: PASS.

- [ ] **Step 5: Manual smoke (coordinator)** — `pnpm dev:web`, confirm toolbar, filters, columns panel, bulk edit, settings all still work. Stop server.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/DataBrowser
git commit -m "refactor(databrowser): extract toolbar/panels + useDataBrowserState orchestrator"
```

### Task 0.8: Phase 0 gate — full verification + consumer check

- [ ] **Step 1: Full typecheck, lint, unit tests**

Run: `pnpm --filter @ga10/web typecheck && pnpm --filter @ga10/web lint && pnpm --filter @ga10/web test`
Expected: PASS.

- [ ] **Step 2: Build (catches RSC/client boundary issues)**

Run: `pnpm --filter @ga10/web build`
Expected: build succeeds.

- [ ] **Step 3: Smoke each consumer family** in `pnpm dev:web`: admin/users, admin/offices, admin/logs, admin/audit, dms, admin/bug-reports. Each list renders. Stop server.

- [ ] **Step 4: Tag the gate**

```bash
git tag databrowser-phase0-complete
```

**⛔ Do not start Phase 1 until Task 0.8 passes.** The module files now exist with stable prop contracts; `DataBrowser.tsx`, `types.ts`, `index.ts`, `hooks/` are FROZEN for Phase 1.

---

## PHASE 1 — Fidelity passes (PARALLEL fan-out, 5 disjoint agents)

Each agent: edits ONLY its folder; reproduces the prototype design (colors, spacing, copy, states) for its area; runs `pnpm --filter @ga10/web typecheck` and `pnpm --filter @ga10/web lint`; does NOT git-commit; does NOT start the dev server; returns a summary + any requested orchestrator prop-contract change. All user-visible strings via `useTranslations('dataBrowser')` (add keys to the dataBrowser namespace; list new keys in the summary). No `any`.

### Task 1.A: Toolbar fidelity — Agent A (owns `toolbar/`)

**Files:** `toolbar/*.tsx` only.
**Design source:** `tmp/databrowser/db-main.jsx` (lines 148–356) + spec §7 "Header & toolbar".

- [ ] **Step 1:** Match desktop toolbar start group: SearchBox (search icon left, clear ×, Escape clears), Filters (badge with active count, blue when `filterCount>0`), Columns, vertical divider, ViewModeToggle (segmented; active = `--color-primary` fill, white icon), DensityToggle (segmented; active = `rgba(37,99,235,0.08)` tint, primary icon; compact/normal/comfortable), Refresh icon, Settings cog.
- [ ] **Step 2:** Match end group: GroupBy dropdown (blue when active, label `Group: X`), `Σ` summary toggle (primary when on), divider, Views, Export, AI (blue when open), divider, footer chevron, theme toggle (sun/moon → wire to app global theme per spec §6.2; if no global hook found, keep local and note it).
- [ ] **Step 3:** Match BrowserSettings dropdown: "Scroll mode" (Pagination/Infinite, check on active) + "Display" (Summary row / Footer bar / Auto-refresh (30s), check when on), exact section-label styling.
- [ ] **Step 4:** Match mobile toolbar (`<640px`): full-width search + Filters badge + `…` overflow (Columns, AI ⌘K, Export CSV/Excel/PDF, Refresh, Toggle theme).
- [ ] **Step 5:** ExportMenu + SavedViewsMenu dropdown markup per `db-panels.jsx` (ExportMenu lines 215–242; SavedViewsMenu 245–270).
- [ ] **Step 6:** `tsc --noEmit` + `biome check` clean on `toolbar/`. Return summary + new i18n keys.

### Task 1.B: Filters fidelity — Agent B (owns `filters/`)

**Files:** `filters/FilterBuilder.tsx`, `filters/ActiveFilterChips.tsx` only.
**Design source:** `tmp/databrowser/db-filter-builder.jsx` + spec §7 "Filters".

- [ ] **Step 1:** FilterBuilder modal ≈580px: per-group AND/OR pill toggle (AND `--color-primary`, OR `#7c3aed`), "Group N — match all/any conditions" label, condition rows (field select / op select / value input / remove ×), leading operator label on rows after the first, "+ Add condition", "+ Add filter group", empty hint state.
- [ ] **Step 2:** Operator list exactly: contains, not_contains, eq, neq, gt, lt, gte, lte (labels: contains / not contains / equals / not equals / > / < / ≥ / ≤). Value input switches to `number` when the column's `filterType==='number'`; select when `filterType==='select'` using `filterOptions`.
- [ ] **Step 3:** "Suggest with AI" appears when total conditions ≥2 (wire to existing AI suggest path if present; otherwise keep the prototype's additive behavior). Footer: Clear all (disabled when empty) / Cancel / Apply filters.
- [ ] **Step 4:** ActiveFilterChips below toolbar: AND chip `#eff6ff/#1e40af/#bfdbfe`, OR chip `#f5f3ff/#5b21b6/#ddd6fe`; leading "N filters:" label, Edit + Clear all buttons; one chip per group (single-condition shows `field op "value"`, multi shows `Group N (count)`).
- [ ] **Step 5:** `tsc --noEmit` + `biome check` clean on `filters/`. Return summary + new i18n keys.

### Task 1.C: Table fidelity — Agent C (owns `table/`)

**Files:** `table/*.tsx` only.
**Design source:** `tmp/databrowser/db-table.jsx` + spec §7 "Table".

- [ ] **Step 1:** Column layout: checkbox 42px + expand chevron 30px + data cols + actions 44px. Sticky header `top:0`; pinned columns `position:sticky; left:42px`. `colSpan` = dataCols + 3.
- [ ] **Step 2:** Density heights/paddings 32/48/64 with `4px 10px` / `9px 14px` / `14px 16px`; header font `fSize-1` uppercase muted; cell ellipsis + `title` tooltip on overflow.
- [ ] **Step 3:** Highlight: first matching `highlightRule` → `box-shadow: inset 3px 0 0 <color>` + 4%-alpha bg (colors red/amber/green/blue/purple); hover = `--color-surface` (preserving highlight); selection = `rgba(37,99,235,0.05)` incl. pinned cells.
- [ ] **Step 4:** Inline edit: dashed-underline affordance on editable cells; text/select inline editor; Enter commits, Escape cancels; `tabIndex={0}` + Enter/F2 to start (a11y). Respect `disableCellEvents`.
- [ ] **Step 5:** Grouping: collapsible group header rows (`--color-surface-raised`), chevron + label + count pill; SummaryRow sticky `bottom:0` (`Σ Summary`, count/active/avg per generic SummaryConfig).
- [ ] **Step 6:** ContextMenu + dot menu share accessible markup: `role="menu"`/`menuitem`, autofocus first item, Escape closes, Arrow up/down navigate, click-outside closes; both end with "Explain with AI" (render only when beneficiary AI active). ExpandedDetail = field grid (or `renderExpandedRow`).
- [ ] **Step 7:** States: indeterminate loading bar over table (`aria-busy`); empty = inbox icon + message (+ Retry on error); infinite-scroll shimmer skeleton rows (threshold 120px). `<caption className="sr-only">`, `aria-sort` on sortable headers, `role="status"`/`role="alert"`.
- [ ] **Step 8:** `tsc --noEmit` + `biome check` clean on `table/`. Return summary + new i18n keys + any prop-contract change the orchestrator must apply (e.g. an added callback) — do NOT edit `DataBrowser.tsx`.

### Task 1.D: Card + Kanban fidelity — Agent D (owns `views/`)

**Files:** `views/CardView.tsx`, `views/KanbanView.tsx` only.
**Design source:** `tmp/databrowser/db-card-kanban.jsx` + spec §7 "Card / Kanban".

- [ ] **Step 1:** CardView grid `repeat(auto-fill, minmax(240px,1fr))` gap 14; card = avatar initials (status-derived color) + name/email (truncated) + Status tag + Office/Grade/Gender rows + actions footer menu; hover/selected border+shadow; **focusable**: `role="button"`, `tabIndex={0}`, Enter/Space → click.
- [ ] **Step 2:** KanbanView 4 status lanes (active/inactive/pending/suspended) with colored headers + count badges, compact cards (name/office/grade+gender chips/actions), `minWidth:640px` horizontal scroll, `role="list"`/`listitem`. Keep existing drag-drop wiring; do not regress `onUpdate` on drop.
- [ ] **Step 3:** Keep status/field mapping generic where the current component is generic; beneficiary-specific labels come from the schema/`renderCard`. Match the prototype's visual treatment.
- [ ] **Step 4:** `tsc --noEmit` + `biome check` clean on `views/`. Return summary + new i18n keys.

### Task 1.E: Panels fidelity — Agent E (owns `panels/`)

**Files:** `panels/AiPanel.tsx`, `panels/ColumnsPanel.tsx`, `panels/BulkEditDialog.tsx` only.
**Design source:** `tmp/databrowser/db-panels.jsx` (AiPanel 4–110, ColumnsPanel 112–150, BulkEditDialog 152–212) + spec §7 "Panels".

- [ ] **Step 1:** AiPanel: intent input + Filter/Summary/Columns/Sort action buttons with spinner ("Thinking…") states; green summary box (`#ecfdf5/#a7f3d0/#065f46`) with Dismiss; preset cards (label + confidence% + chips, hover ring) applying `filterGroups`; data-quality tags (info/warning/danger by %) + anomaly tags; skeleton/spinner during LLM calls. Preserve current wiring to the real AI endpoints — do not replace real calls with mocks.
- [ ] **Step 2:** ColumnsPanel: per-column row = decorative drag handle (per spec §6.5, NOT functional) + header (dimmed when hidden) + pinned tag + pin/unpin button + Visible/Hidden toggle; footer Reset defaults / Done.
- [ ] **Step 3:** BulkEditDialog: editable-field select → value input (or select for `editType:'select'`) → "Will set X = Y on N rows" preview → Apply with progress (busy → Done! → close); wire to call the existing `onUpdate(id, {[field]: value})` per selected row with success/fail counting.
- [ ] **Step 4:** `tsc --noEmit` + `biome check` clean on `panels/`. Return summary + new i18n keys.

---

## PHASE 2 — Integration + verification (SEQUENTIAL, coordinator)

### Task 2.1: Integrate parallel results

- [ ] **Step 1:** Apply any prop-contract changes the Phase 1 agents requested to `DataBrowser.tsx` / `types.ts` / hooks (the only place those files are edited after Phase 0).
- [ ] **Step 2:** Merge all new i18n keys into the `dataBrowser` namespace across every locale file (use the `add-translation-key` skill / `pnpm --filter @ga10/web i18n:sync` if available).
- [ ] **Step 3:** Run: `pnpm --filter @ga10/web typecheck && pnpm --filter @ga10/web lint && pnpm --filter @ga10/web test`
Expected: PASS.
- [ ] **Step 4:** Commit: `git commit -am "feat(databrowser): fidelity pass to match approved prototype"`

### Task 2.2: Screenshot-diff pass

- [ ] **Step 1:** `pnpm dev:web`; open the beneficiaries browser; use Playwright MCP (`browser_navigate` + `browser_take_screenshot`) at 1440px wide.
- [ ] **Step 2:** Compare against `tmp/databrowser/screenshots/databrowser-preview.png`. Enumerate deltas (toolbar layout, header copy, table density, summary row, chips, states).
- [ ] **Step 3:** Fix deltas in the owning module file. Re-screenshot until faithful. Repeat at 375px (mobile) to confirm the overflow `…` toolbar.
- [ ] **Step 4:** Commit fixes.

### Task 2.3: E2E + a11y

- [ ] **Step 1:** Run: `pnpm --filter @ga10/web test:e2e -- beneficiaries`
Expected: PASS. Fix selectors changed by the redesign.
- [ ] **Step 2:** Keyboard pass in-browser: Tab order, Enter/F2 inline edit, Escape closes overlays, ⌘K AI, ⌘C copies TSV, arrow nav in menus, card focusable. Fix gaps.
- [ ] **Step 3:** Run full suite: `pnpm --filter @ga10/web test:e2e`
Expected: PASS (or only pre-existing unrelated failures).
- [ ] **Step 4:** Commit; open PR against `master` when the user approves.

---

## Self-review notes

- **Spec coverage:** §4 architecture → Phase 0 Tasks 0.3–0.7; §5 API preserved → frozen-file rule + Task 0.8 consumer check; §6.1 density → 0.2; §6.2 theme → 1.A step 2; §6.3 palette → 1.C step 3; §6.4 summary → 1.C step 5; §6.5 column DnD decorative → 1.E step 2; §7 full fidelity checklist → Tasks 1.A–1.E; a11y/shortcuts → 0.5 + 1.C step 6/7 + 2.3.
- **Parallel safety:** disjoint folder ownership; orchestrator/types/index/hooks frozen during Phase 1; no agent git/dev-server; coordinator commits.
- **Testable logic** (the genuinely unit-testable parts) covered by real tests: `useDerivedRows` (0.4), `rowsToTsv` (0.5). Component fidelity verified by screenshot-diff + e2e (the appropriate tool for visual work).
```
