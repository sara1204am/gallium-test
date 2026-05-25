# Catalog Editor Rebuild — Design Spec

**Date:** 2026-05-23
**Branch:** `feat/catalog-editor-rebuild`
**Author:** Abel + Claude
**Status:** Approved (design); ready for implementation

## 1. Goal

Replace the standalone catalog editor at `/catalogs` with a polished
single-screen **workbench** based on the Claude-design prototype in
`tmp/catalog editor/`. The prototype is a PrimeReact 3-pane app (top bar +
catalog tree sidebar + editable items table) with inline cell editing,
per-language columns, AI flows, and view settings.

Scope is **only** `/catalogs` (standalone). The form-engine catalog editor at
`admin/form-engine/catalogs` is **out of scope** and untouched.

## 2. Decisions (locked)

1. **Scope:** only `/catalogs` standalone editor is replaced.
2. **Hierarchy:** migrate to a strict single-parent tree via a new
   `catalog.parentCatalogId`. The existing `catalog_dependency` DAG is **kept**
   and synchronized (it is read at runtime by `Ga10FormsSelect` and
   `CatalogGraphEngine` for cascading selects — must not break).
3. **Extras kept & integrated:** Import, Export, Clone, and extra Dependency
   management remain available (surfaced in the workbench top bar / catalog menu).
4. **Icon:** add a nullable `catalog.icon` column to support the icon picker.

## 3. Current state (as-is)

- UI: `app/(dashboard)/catalogs/page.tsx` (native-table list) +
  `[id]/page.tsx` (tabbed editor: Items / Deps / Settings / Translations) +
  `catalog-list-client.tsx` + `new/page.tsx` + `@modal/(.)catalogs/new`.
- Server: `catalog.service.ts`, `catalog.repository.ts`, `catalog-ai.service.ts`,
  `catalog-export/import.service.ts`, schemas in `server/http/schemas/catalog.ts`.
- API: `/api/catalogs` (CRUD), `/api/catalogs/[id]/items[/itemId]`,
  `/api/catalogs/reorder` (items), `/import`, `/export`, `/clone`, `/bulk`,
  `/[id]/deps`, `/[id]/items`. AI: `/api/ai/catalog-translate`,
  `/api/ai/catalog-suggest` (text alternatives, NOT new items).
- Client: `lib/api/catalog.ts` (`CatalogRow`, `CatalogItemRow`, CRUD fns).
- Hook: `useCatalogTranslation` exposes `ALL_LOCALES`, `LOCALE_CONFIG`
  (flags, names, RTL).
- PrimeReact is used in 86 files; the catalog pages are an exception (native).

## 4. Data model / migration (Prisma)

One migration adds three columns to `catalog`:

- `parentCatalogId String? @map("parent_catalog_id") @db.VarChar(50)` — self-FK,
  nullable. Structural tree parent.
- `sortOrder Int @default(0) @map("sort_order")` — order among siblings in tree.
- `icon String? @db.VarChar(50)` — PrimeIcons class (e.g. `pi-folder`).

Self-relation `parentCatalog` / `childCatalogs` (`onDelete: SetNull` for the
column relation; structural delete handled in service with confirmation).
Add `@@index([parentCatalogId])`.

`catalog_dependency` is **unchanged**. The service keeps a dependency row in
sync with the structural parent:
- On create/update with `parentCatalogId = P`: ensure
  `catalog_dependency(child=self, parent=P)` exists; if the structural parent
  changed from `P0`→`P`, remove the `P0` structural dependency **only if** it
  was the structural one (track which dependency is structural by matching
  `parentCatalogId`). Extra (non-structural) dependencies added via the Deps
  panel are left intact.
- `parentItemId` (item-level parent) is unchanged; the items table "parent"
  column reads/writes it, listing items from the parent catalog.

## 5. Server layer changes

- `catalog.repository.ts` / `catalog.service.ts`:
  - Accept/return `parentCatalogId`, `sortOrder`, `icon`.
  - `getTree()` — all catalogs with parent/sort for the sidebar.
  - `setParent()` logic with `catalog_dependency` sync (see §4).
  - `reorderTree()` — bulk update `parentCatalogId` + `sortOrder` from a
    flattened node list.
- New endpoints:
  - `PATCH /api/catalogs/reorder-tree` — `{ nodes: [{id, parentCatalogId, sortOrder}] }`.
  - `GET /api/catalogs/[id]/overlap` — server-side grouped query returning other
    catalogs that share item `code`s: `[{catalogId, code, count, sharedCodes}]`.
- AI (new — existing `catalog-suggest` is text-only, does not fit):
  - `POST /api/ai/catalog-suggest-items` → `catalogSuggestItems(ctx, {...})`
    returns `[{ code, labels: {locale: text} }]`. Inputs: catalog name/desc,
    optional parent item context, existing codes, target locales, count.
  - `POST /api/ai/catalog-sort-items` → `catalogSortItems(ctx, {...})` returns
    ordered item ids. Inputs: catalog name/desc, items (id/code/label), hint.
  - Reuse `POST /api/ai/catalog-translate` for "fill missing languages"
    (per-row and per-language) and "translate all" (sequential loop client-side
    with progress).
- All new endpoints: `withAuth`, Zod schemas in `server/http/schemas/catalog.ts`,
  thin controller → service, per server-layer rule.

## 6. UI architecture

Pages render a shared client component:
- `app/(dashboard)/catalogs/page.tsx` → `<CatalogWorkbench />`.
- `app/(dashboard)/catalogs/[id]/page.tsx` → `<CatalogWorkbench selectedId={id} />`.
  Selecting a catalog calls `router.push('/catalogs/'+id)` for deep-linking.

**Removed:** `catalog-list-client.tsx`, the tabbed `[id]/page.tsx` body,
`catalogs/new/page.tsx`, `@modal/(.)catalogs/new` (creation moves to dialog).

**New components** co-located in `app/(dashboard)/catalogs/components/`:
- `CatalogWorkbench.tsx` — shell + state + TanStack Query + toasts + dialog
  orchestration. (Integration point — assembled last by orchestrator.)
- `CatalogTree.tsx` — PrimeReact `Tree`: hierarchy via `parentCatalogId`, item
  counts, hover actions (add child / edit / delete), drag-reorder, view-settings
  footer (density, show IDs, pin columns).
- `ItemsTable.tsx` — PrimeReact `DataTable`: inline cell editing; `#`
  (`sortOrder`, repositionable), `code`, parent column (when catalog has a
  parent), per-language columns with missing-count pill, row actions, drag
  reorder, search, parent filter, language multiselect, AI toolbar.
- `CatalogDialog.tsx` — create/edit catalog (RHF + Zod): name(+translations),
  code, description(+translations), parent, icon picker.
- `ItemDialog.tsx` — create/edit item (RHF + Zod): code, parent item, all
  language labels, per-language AI fill.
- `AiTranslateAllModal.tsx` — bulk translate from→to with overwrite toggle.
- `AiSuggestItemsModal.tsx` — generate N item suggestions, select, apply.
- `OverlapBanner.tsx` — cross-catalog overlap banner + per-cell shared warnings.
- `types.ts` — shared view-model types (created in foundation wave).

**Extras integration:** Import/Export/Clone buttons in the catalog header;
extra Dependencies managed via a dialog reachable from the catalog menu (reuse
existing `CatalogExportDialog`, `CatalogImportDialog`, clone endpoint, deps API).

**View settings** (density, showIds, pin first/last col, visible languages) →
`localStorage`. Languages/flags/RTL from `useCatalogTranslation`.

**i18n:** all strings via `useTranslations()`; ~80 new keys under
`dashboardPages.catalogs.*`, propagated to every locale file.

## 7. Data flow

TanStack Query keys: `['catalogs']` (tree), `['catalog-items', id]`,
`['catalog-overlap', id]`. Mutations (catalog/item CRUD, reorder, inline edit)
invalidate affected keys. Inline cell edit → `updateItem`. `code` unique per
catalog blocks save (toast + invalid field); cross-catalog duplicate → soft warn.

## 8. Errors / edge cases

- Code conflict → error toast + invalid field, no save.
- Delete catalog with children/items → confirm dialog with cascade counts.
- AI unavailable/partial → toast with OK/failed counts.
- Manual drag-reorder disabled while a column sort is active (matches prototype).

## 9. Testing

- Unit (Vitest + RTL): `CatalogTree`, `ItemsTable` (inline edit, dup validation,
  missing counts), dialogs (RHF+Zod).
- Service: `parentCatalogId`↔`catalog_dependency` sync, `reorderTree`, AI
  suggest/sort (mock LLM).
- E2E (Playwright): create catalog → add item → inline edit → reorder → AI
  translate.

## 10. Parallel orchestration plan (subagents)

**Wave 0 — Foundation (sequential, blocks all; orchestrator or single agent):**
- Prisma migration (`parentCatalogId`, `sortOrder`, `icon` + relation/index),
  `prisma generate`.
- Freeze contracts: extend `lib/api/catalog.ts` types + add client fns
  (`reorderCatalogTree`, `getCatalogOverlap`, `aiSuggestItems`, `aiSortItems`).
- Add **all** Zod schemas for new endpoints in `schemas/catalog.ts`.
- Create `components/types.ts` shared view-model types.

**Wave 1 — Parallel (disjoint files):**
- Agent A (server): `catalog.repository.ts` + `catalog.service.ts`
  (parentCatalogId sync, tree, reorderTree, icon) + routes `reorder-tree`,
  `[id]/overlap`.
- Agent B (AI): `catalog-ai.service.ts` (`catalogSuggestItems`, `catalogSortItems`)
  + routes `ai/catalog-suggest-items`, `ai/catalog-sort-items`.
- Agent C (i18n): add ~80 keys to all locale files.

**Wave 2 — UI leaves (parallel; depend on Wave 0 contracts only):**
- Agent D: `CatalogTree.tsx`, `CatalogDialog.tsx`.
- Agent E: `ItemsTable.tsx`, `ItemDialog.tsx`.
- Agent F: `AiTranslateAllModal.tsx`, `AiSuggestItemsModal.tsx`, `OverlapBanner.tsx`.

**Wave 3 — Integration (orchestrator, sequential):**
- `CatalogWorkbench.tsx` + `page.tsx` + `[id]/page.tsx` wiring.
- Remove old files; update local `AGENTS.md`.
- `pnpm -w typecheck && pnpm -w lint && pnpm -w test`; fix to green.

Conflict avoidance: Wave 0 owns all shared contract files (client, schemas,
types). Wave-1/2 agents create new files or own a disjoint set; no two agents
edit the same file in the same wave.
