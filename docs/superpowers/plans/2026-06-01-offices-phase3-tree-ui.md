# Offices Refactor — Phase 3 (Tree UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Bring the `/admin/offices` tree to the prototype's UX: a toolbar with search (`/` shortcut, count, Collapse/Expand all), client-side filtering with ancestor auto-expand + banner, a NodePreviewDialog on row click, a 5-item context menu (Edit, Add child, Quick-add, View detail, Delete-with-PRConfirmDialog), a QuickAddDialog, loading skeletons, empty/no-result states, auto-expand to depth 2 — split into focused components — while keeping the existing drag-and-drop + root drop zone and wiring everything to the real TanStack Query API.

**Architecture:** Refactor the existing `office-tree-client.tsx` (which already has DnD, context menu Edit/Add child/Delete, root drop zone, `['office-tree']` query + move/delete mutations) into an orchestrator that composes new focused components and a `useTreeState` hook. Visual fidelity follows the prototype (UI source of truth); behavior wires to the existing API client (`@/lib/api/office`). NO new backend in this phase (lazy-loading + Redis cache is deferred — see Task 9, gated separately).

**Tech Stack:** Next.js 15 / React 19 client components, PrimeReact (PRDialog, PRDropdown, PRInputText, PRMenu, confirmDialog, PRChip, PRDivider, PRSkeleton, PRDataTable), TanStack Query, next-intl, Vitest.

**Authoritative references (read these for exact markup/tokens/behavior — they are the no-placeholder source):**
- Visual + behavior spec: `tmp/offices/office/offices-spec.md` §4 (design tokens), §7 (tree: toolbar, TreeRow anatomy, context menu, NodePreviewDialog, QuickAddDialog, search algorithm, states, auto-expand), §12 (shared components).
- Prototype implementation to port: `tmp/offices/office/offices-tree.jsx` (full tree), `tmp/offices/office/offices-components.jsx` (TypeBadge/CodeBadge/StatusBadge/StatusDot/SkeletonRows/HoursDisplay/Btn), `tmp/offices/office/offices-data.js` (OFFICE_TYPE_LABELS, OFFICE_TYPE_OPTIONS, TYPE_COLORS, getOfficePath, MOCK_STATS).
- Prototype screenshot: `tmp/offices/office/screenshots/offices-v2.png`.

**CSS class-name contract (MUST match — the Phase 5 Playwright tests in offices-spec.md §18 select on these):** `tree-toolbar`, `tree-search-wrap`, `tree-search-icon`, `tree-search-input`, `tree-search-clear`, `tree-count-label`, `tree-ctrl-btn`, `tree-body`, `tree-inner`, `tree-empty`, `tree-filter-banner`, `tree-row`, `tree-row--root`, `tr-toggle`, `tr-icon`, `tr-label`, `tr-name`, `tr-city`, `tr-meta`, `tr-count`, `tr-action`, `tree-children`; PrimeReact menu danger item `p-menuitem-danger`.

**Constraints:** All user-visible strings via `useTranslations` (add keys to `messages/en.json`, then note for `pnpm i18n:sync`). No `any`. Server/client import rules. Keep the pre-existing-baseline gate: web typecheck must stay at the 17 known zodResolver errors (no NEW errors); the tree code itself must be error-free.

Branch: `offices-refactor` (continues from Phase 2 HEAD `30b91e3`).

---

## File Structure

```
apps/web/src/app/(dashboard)/admin/offices/
├── office-tree-client.tsx          # MODIFY → orchestrator (compose hook + components, mutations, toasts, DnD)
├── offices.css                     # CREATE → scoped tree/toolbar styles using design tokens (§4)
├── hooks/
│   └── useTreeState.ts             # CREATE → expandedKeys, search filter, ancestor expand, collapse/expand all, initExpandedKeys
└── components/
    ├── TreeNode.tsx                # CREATE → recursive row (toggle/icon/label/meta/action) + DnD; keeps tree-row classes
    ├── TreeNodeActions.tsx         # CREATE → PRMenu (5 items) + delete via confirmDialog
    ├── TreeSearch.tsx              # CREATE → toolbar (search + count + collapse/expand all)
    ├── NodePreviewDialog.tsx       # CREATE → 480px preview dialog
    └── QuickAddDialog.tsx          # CREATE → 400px quick-add dialog
apps/web/src/components/offices/
├── badges.tsx                      # CREATE → TypeBadge, CodeBadge, StatusBadge, StatusDot (shared)
├── SkeletonRows.tsx                # CREATE → tree loading skeleton
├── HoursDisplay.tsx               # CREATE → read-only hours table
└── office-types.ts                 # CREATE → OFFICE_TYPE_LABELS, OFFICE_TYPE_OPTIONS, TYPE_COLORS, getOfficePath helper
```

---

## Task 1: Shared office constants + badge components

**Files:** Create `apps/web/src/components/offices/office-types.ts`, `apps/web/src/components/offices/badges.tsx`, `apps/web/src/components/offices/HoursDisplay.tsx`, `apps/web/src/components/offices/SkeletonRows.tsx`.

- [ ] **Step 1: `office-types.ts`** — port from `tmp/offices/office/offices-data.js`. Export:
  - `OFFICE_TYPE_LABELS: Record<OfficeType,string>` (the 10 labels: HQ→'Headquarters', REGIONAL_OFFICE→'Regional Office', HOSPITAL→'Hospital', CLINIC→'Clinic', PHARMACY→'Pharmacy', LABORATORY→'Laboratory', ADMINISTRATIVE→'Administrative', WAREHOUSE→'Warehouse', FIELD_OFFICE→'Field Office', OTHER→'Other').
  - `OFFICE_TYPE_OPTIONS: { label: string; value: OfficeType }[]` (from the labels, for dropdowns).
  - `TYPE_COLORS: Record<OfficeType,{ bg: string; text: string }>` (exact values from `offices-spec.md` §4.2).
  - `getOfficePath(officeId, offices): string` — builds the breadcrumb path ("Root / Child / …") from a flat `OfficeRow[]` (port the prototype helper).
  Import `OfficeType` from `@/lib/api/office` (the client union, NOT @prisma/client). Add a Vitest `office-types.test.ts` covering `getOfficePath` (root, nested) and that every OfficeType has a label + color.

- [ ] **Step 2: `badges.tsx`** — port `TypeBadge`, `CodeBadge`, `StatusBadge`, `StatusDot` from `offices-components.jsx` (§12.1/12.5/12.6) as `'use client'` React+TS components using PrimeReact `Tag`. Exact styles per spec §12. Props: `TypeBadge({ typeId, small? })`, `CodeBadge({ code })`, `StatusBadge({ status, deleted? })`, `StatusDot({ status })`. Strings (Active/Inactive/Deleted) via `useTranslations('offices')`.

- [ ] **Step 3: `HoursDisplay.tsx`** — `HoursDisplay({ hours }: { hours: OperatingHours[] | null })` using PrimeReact `DataTable`/`Column` (Days, Open mono, Close mono) per §12.3; renders `—` when empty.

- [ ] **Step 4: `SkeletonRows.tsx`** — `SkeletonRows({ count = 6 })` using PrimeReact `Skeleton` mimicking tree rows with alternating indent (§12.10).

- [ ] **Step 5:** typecheck + the new unit test pass; commit `feat(offices): shared office type constants, badges, hours display, skeletons`.
  Gate: `pnpm --filter @ga10/web typecheck` total errors still 17 (none in the new files); `pnpm --filter @ga10/web test -- src/components/offices/office-types.test.ts` passes.

---

## Task 2: `useTreeState` hook (logic, TDD)

**Files:** Create `apps/web/src/app/(dashboard)/admin/offices/hooks/useTreeState.ts` + `useTreeState.test.ts`.

This isolates the tree's pure logic so it is unit-testable without rendering.

- [ ] **Step 1: Write the failing test** `useTreeState.test.ts` (Vitest + @testing-library/react `renderHook`). Cover, against a small fixture `OfficeRow[]` (root → child → grandchild + a soft-deleted node):
  - `initExpandedKeys(offices, 2)` expands roots + depth-1 (not depth-2 leaves), excludes soft-deleted.
  - `toggleExpand(id)` flips a node.
  - `expandAll()` sets all non-deleted; `collapseAll()` empties.
  - search: setting `filter='hospital'` yields `filteredIds` = matches (name/code/cityCt/typeLabel) + their ancestors; non-matches excluded; soft-deleted excluded; ancestors auto-added to expanded.
  - clearing the filter restores the previous expand state.

- [ ] **Step 2:** run it, verify it FAILS.

- [ ] **Step 3: Implement `useTreeState(offices: OfficeRow[])`** returning `{ expandedKeys, toggleExpand, expandAll, collapseAll, filter, setFilter, filteredIds, visibleRoots }`. Port the algorithm from `offices-tree.jsx` lines 6-26, 260-299, 338-340 (getAncestorIds over the flat list, initExpandedKeys depth 2, filteredIds memo using `OFFICE_TYPE_LABELS`, auto-expand-ancestors effect, restore-on-clear). Use `OFFICE_TYPE_LABELS` from Task 1.

- [ ] **Step 4:** run tests, verify PASS.

- [ ] **Step 5:** commit `feat(offices): useTreeState hook with search + expand logic (TDD)`.

---

## Task 3: `TreeSearch` toolbar component

**Files:** Create `components/TreeSearch.tsx`; create `offices.css` (toolbar portion).

- [ ] **Step 1:** Build `TreeSearch({ filter, onFilter, count, onExpandAll, onCollapseAll, searchRef })` porting the toolbar markup from `offices-tree.jsx` lines 346-377 using the EXACT class names (`tree-toolbar`, `tree-search-wrap`, `tree-search-icon`, `tree-search-input`, `tree-search-clear`, `tree-count-label`, `tree-toolbar-sep`, `tree-ctrl-btn`). Placeholder + count + Collapse/Expand labels via `useTranslations('offices.tree')`. Escape in the input clears the filter. The `/` global shortcut lives in the orchestrator (Task 7) and focuses `searchRef`.
- [ ] **Step 2:** Add the toolbar styles to `offices.css` using design tokens from §4 (tree toolbar padding `8px 16px`, search input, filter banner colors `#eef2ff`/`#c7d2fe`/`#6366f1`). Import `offices.css` from the orchestrator.
- [ ] **Step 3:** typecheck (still 17), commit `feat(offices): tree toolbar (search + count + expand/collapse all)`.

---

## Task 4: `TreeNode` + `TreeNodeActions` (row + context menu, keep DnD)

**Files:** Create `components/TreeNode.tsx`, `components/TreeNodeActions.tsx`; extend `offices.css` (row styles).

- [ ] **Step 1: `TreeNode`** — recursive row porting `offices-tree.jsx` lines 156-234 with EXACT classes (`tree-row`, `tree-row--root`, `tr-toggle`, `tr-icon`, `tr-label`, `tr-name`, `tr-city`, `tr-meta`, `tr-count`, `tr-action`, `tree-children`). Uses `TypeBadge`/`CodeBadge`/`StatusDot` from Task 1. Props: `{ office, offices, depth, expandedKeys, onToggle, onPreview, onMenu(e, office), dnd }`. **Preserve the existing drag-and-drop** behavior from the current `office-tree-client.tsx` (draggable rows, drop target highlight, root drop zone, `moveOffice` on drop) — fold the DnD handlers in via the `dnd` prop or co-located handlers. Row click (not toggle/action) → `onPreview(office.id)`. Children rendered only when expanded and present in the (possibly filtered) `offices` list.
- [ ] **Step 2: `TreeNodeActions`** — wraps a PrimeReact `Menu` (popup) exposing the 5 items per spec §7.5: Edit, Add child, Quick-add, View detail, separator, Delete (`className: 'p-menuitem-danger'`). Delete uses PrimeReact `confirmDialog({ message: t('tree.deleteConfirm', {name}), header, acceptClassName:'p-button-danger', acceptLabel: t('actions.delete') })` → on accept call the delete mutation. Expose `toggle(e, office)` so the row's `⋮` opens the menu for the right node (use an `actionNode` ref like the prototype). Provide the danger-item CSS (§7.5) in `offices.css`.
- [ ] **Step 3:** row + children CSS in `offices.css` (indent guide `border-left:1.5px solid #e2e8f0; margin-left:17px; padding-left:10px`, hover, `.tr-action{opacity:0}` revealed on `.tree-row:hover`, min-heights per §4.4).
- [ ] **Step 4:** typecheck (still 17), commit `feat(offices): TreeNode row + TreeNodeActions context menu (5 items, confirm delete), DnD preserved`.

---

## Task 5: `NodePreviewDialog`

**Files:** Create `components/NodePreviewDialog.tsx`.

- [ ] **Step 1:** Port `offices-tree.jsx` lines 29-97 to a `'use client'` TS component: `NodePreviewDialog({ office, offices, visible, onHide, onEdit, onViewDetail, stats? })` (480px PRDialog). Header emoji+name+`getOfficePath`. Badges row (StatusBadge/TypeBadge/CodeBadge). 2-col grid of non-empty fields (Parent in blue, City, Country, Phone, GPS mono). `HoursDisplay` when hours present. Divider. Stats chips (beneficiaries/documents/AI) when `stats` provided — `stats` is optional here; the real stats fetch is Phase 4 (pass `undefined` for now, so the chips section is simply hidden). Footer: Edit (primary) / Full details (secondary) / Close (ghost, `marginLeft:auto`). Strings via `useTranslations`.
- [ ] **Step 2:** typecheck (still 17), commit `feat(offices): NodePreviewDialog`.

---

## Task 6: `QuickAddDialog`

**Files:** Create `components/QuickAddDialog.tsx`.

- [ ] **Step 1:** Port `offices-tree.jsx` lines 100-153: `QuickAddDialog({ parentId, parentName, visible, onHide, onAdd, existingCodes })` (400px). Fields: code (required, uppercase, monospace, autoFocus), name, typeId (PRDropdown of `OFFICE_TYPE_OPTIONS`). Client validation: required, regex `/^[a-zA-Z0-9_-]+$/`, not in `existingCodes`. Enter submits, Escape cancels. `onAdd({ code, name, typeId, parentId })` is wired by the orchestrator to the create mutation (replace the prototype's 500ms setTimeout with the real mutation's pending state — show "Adding…"/disabled while pending). Strings via `useTranslations`.
- [ ] **Step 2:** typecheck (still 17), commit `feat(offices): QuickAddDialog`.

---

## Task 7: Orchestrator — compose everything in `office-tree-client.tsx`

**Files:** Modify `apps/web/src/app/(dashboard)/admin/offices/office-tree-client.tsx`; import `offices.css`.

- [ ] **Step 1:** Refactor the existing client to: keep the `['office-tree']` `useQuery` (getOfficeTree) and flatten it to `OfficeRow[]` for `useTreeState` (or fetch flat — keep current data source). Wire `useTreeState`. Render `<TreeSearch>` + body (`tree-body`/`tree-inner`). Show `<SkeletonRows count={10}/>` while loading (keep a short initial loading state). Empty states: no offices (icon + "No offices yet" + Add-first button → `/admin/offices/new`) and no-results (search icon + "No results for '…'" + Clear). Filter banner when searching. Render `<TreeNode>` roots (filtered via `useTreeState.visibleRoots`). Mount `<TreeNodeActions>` (PRMenu) once; the row `⋮` calls its `toggle`. Mount `<NodePreviewDialog>` and `<QuickAddDialog>` controlled by local state (`previewId`, `quickAddParentId`).
- [ ] **Step 2:** Wire actions to real mutations (TanStack): Edit → `router.push('/admin/offices/'+id)` (detail) or open edit modal per existing pattern; Add child → `/admin/offices/new?parentId=`; View detail → `/admin/offices/'+id`; Delete → confirmDialog → `deleteOffice` mutation → invalidate `['office-tree']` + success toast; Quick-add → `createOffice` mutation → invalidate + expand parent + toast. Preserve the existing DnD `moveOffice` mutation + cycle-error banner. Keep the `/` global keyboard shortcut focusing the search input.
- [ ] **Step 3:** Use the app's existing toast mechanism (match how other modules toast; do not invent `window.showToast`). 
- [ ] **Step 4:** Gate — `pnpm --filter @ga10/web typecheck` total still 17 (none in offices files); `pnpm --filter @ga10/web lint` no NEW errors in changed files; build the route is exercised in Phase 5. Commit `feat(offices): compose tree UI — search, preview, quick-add, context menu, skeletons, states`.

---

## Task 8: Phase 3 gate

- [ ] **Step 1:** `pnpm --filter @ga10/web typecheck` → 17 (baseline), none in `app/(dashboard)/admin/offices/**` or `components/offices/**`.
- [ ] **Step 2:** `pnpm --filter @ga10/web test -- src/components/offices src/app/\(dashboard\)/admin/offices` → green.
- [ ] **Step 3:** Manual smoke (`pnpm dev`): `/admin/offices` shows toolbar + tree; search filters + banner + ancestor expand; `/` focuses search; row click opens preview; `⋮` shows 5-item menu; Delete shows confirm; Quick-add creates a child; Collapse/Expand all work; DnD still reparents. Report what was verified.
- [ ] **Step 4:** commit any fixups `chore(offices): phase 3 tree UI verification`.

---

## Task 9 (DEFERRED / OPTIONAL — gate before building): Lazy-loading + Redis tree cache

> Per design §1.6/§13.3. Pure performance for orgs ≥ `OFFICE_TREE_LAZY_THRESHOLD` (200). With the 3-office demo this is invisible. **Do NOT build without an explicit go-ahead** — it adds a `/api/admin/offices/children` endpoint, repo `findChildren`, server-side count threshold, Redis `office:tree` cache (TTL 300s) with write-invalidation, and client lazy-expand. The controller will check in before scheduling this.

---

## Self-Review notes (author)

- **Spec coverage (§7):** toolbar+search+shortcut+count+collapse/expand (T3/T7), search algorithm + banner + states (T2/T7), TreeRow anatomy (T4), context menu 5 items + confirm delete (T4), NodePreviewDialog (T5), QuickAddDialog (T6), skeletons (T1/T7), auto-expand depth 2 (T2), shared badges/hours (T1). DnD preserved (T4/T7). Lazy-loading/cache explicitly deferred (T9).
- **Class-name contract** enumerated so Phase 5 Playwright selectors match.
- **No placeholders:** each task names exact files, the prototype lines to port, the class names, and the algorithmic source; logic-heavy `useTreeState` is TDD with concrete cases.
- **Gate model:** typecheck must stay at the 17 pre-existing zodResolver errors (the tree code adds none).
- **Type consistency:** `OfficeType`/`OperatingHours` come from the client `@/lib/api/office` union (no @prisma/client in client components).
