# DataBrowser — Generic list browser

Reused by every list screen: beneficiaries, admin/users, DMS, admin/logs, admin/audit, bug-reports.

## Architecture

- `DataBrowser.tsx` — the orchestrator (TanStack Query, URL sync, saved views, modals, bulk bar).
- `table/TableView.tsx` — **legacy** hand-rolled `<table>` view. Do not add features here — use `DataTablePrimeView`.
- `table/DataTablePrimeView.tsx` — **current** PrimeReact `DataTable` view. Accepts the same props as `TableView` (drop-in replacement).
- `views/CardView.tsx`, `views/KanbanView.tsx` — card and kanban views (PrimeReact-free, custom).
- `hooks/useLanes.ts` — client-side lane slicing for kanban pagination.
- `toolbar/Toolbar.tsx` + subcomponents — shared toolbar (search, filters, column panel, saved views, density, export, settings).

## Feature flag

The orchestrator accepts `usePrimeDataTable?: boolean` (default `false`). Set to `true` per-consumer to activate the PrimeReact-backed table. Env var `NEXT_PUBLIC_DATATABLE_PRIME=1` enables it globally (use in staging/prod rollback).

## Adding a new consumer

1. Create `_browser-schema.tsx` with `BrowserColumn<R>[]`.
2. Create the fetcher function matching `(params: DataParams) => Promise<DataPage<R>>`.
3. Render `<DataBrowser<R> moduleId="..." columns={...} fetchData={...} />`.
4. Pass `usePrimeDataTable` to opt into the PrimeReact view.

## PrimeReact DataTable decisions

- **Reorderable columns**: disabled. The `ColumnsPanel` (drag-to-reorder) is the single source of truth.
- **Inline editing**: uses the legacy `CellContent` component (not PrimeReact's `editMode="cell"`) to preserve optimistic update + undo toast.
- **Column filters**: use PrimeReact's built-in `filter` + `filterMatchMode` (not the legacy `ColumnHeaderFilter`).
- **Frozen columns**: use Column `frozen` + `alignFrozen="left"`. The frozen width is computed dynamically.
- **Resizable columns**: `resizableColumns` + `columnResizeMode="fit"`. Widths are persisted only on `onColumnResizeEnd` (avoids per-pixel re-renders).
- **Virtualization**: `virtualScrollerOptions` with `itemSize` based on row height. Disabled when grouping or expansion is active.

## Kanban lane pagination

`useLanes` hook slices kanban lanes client-side by `pageSize`. Supports both button-based (`scrollMode='paginate'`) and infinite-sentinel (`scrollMode='infinite'`) lane loading. No backend changes needed.
