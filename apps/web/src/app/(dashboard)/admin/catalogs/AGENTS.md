# Catalogs route — Catalog Editor Workbench

Single-screen workbench that replaced the former list + tabbed-detail editor.

## Structure

- `page.tsx` → renders `<CatalogWorkbench />` (no preselection).
- `[id]/page.tsx` → renders `<CatalogWorkbench selectedId={id} />`. Selecting a
  catalog navigates to `/admin/catalogs/<id>` (deep-linkable).
- `components/` — all workbench UI (client components):
  - `CatalogWorkbench.tsx` — shell + state + TanStack Query + AI handlers +
    dialog orchestration. Integration point; imports the global stylesheet.
  - `CatalogTree.tsx` — PrimeReact `Tree` sidebar (hierarchy by
    `parentCatalogId`, drag-reorder, hover actions, view-settings footer).
  - `ItemsTable.tsx` — PrimeReact `DataTable` with inline cell editing,
    per-language columns, missing-count pills, AI toolbar, row reorder.
  - `CatalogDialog.tsx` / `ItemDialog.tsx` — create/edit (React Hook Form + Zod).
  - `AiTranslateAllModal.tsx` / `AiSuggestItemsModal.tsx` — bulk AI flows.
  - `OverlapBanner.tsx` — cross-catalog overlap banner.
  - `DependenciesDialog.tsx` — manage extra (non-structural) catalog dependencies.
  - `catalog-workbench.css` — global stylesheet (ported from the design prototype).
  - `types.ts` — shared view-model types + `ViewSettings` (localStorage).

## Data model note

Catalogs use a **strict single-parent tree** via `catalog.parentCatalogId`
(plus `sortOrder`, `icon`). The legacy `catalog_dependency` DAG is **kept** and
the structural parent is mirrored into it by `catalog.service` so cascading
selects (`Ga10FormsSelect`, `CatalogGraphEngine`) keep working. Item hierarchy
stays on `catalog_item.parentItemId`.

## Conventions

- All strings via `useTranslations('dashboardPages')` under `catalogs.workbench.*`
  (defined in `apps/web/messages/{es,en}.json`).
- Languages/flags/RTL from `@/hooks/useCatalogTranslation` (`ALL_LOCALES`,
  `LOCALE_CONFIG`). View settings (density, pins, visible languages) persist to
  `localStorage` under `catalog-workbench:view-settings:v1`.
- Client → `@/lib/api/catalog` → Route Handlers → `catalog.service` →
  `catalog.repository`. AI item flows use `/api/ai/catalog-{translate,suggest-items,sort-items}`.
