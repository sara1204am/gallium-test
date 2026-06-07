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

The orchestrator accepts `usePrimeDataTable?: boolean` (default `true`). The PrimeReact-backed table is now the default; set it to `false` per-consumer to fall back to the legacy `TableView` (deprecated).

## Adding a new consumer

1. Create `_browser-schema.tsx` with `BrowserColumn<R>[]`.
2. Create the fetcher function matching `(params: DataParams) => Promise<DataPage<R>>`.
3. Render `<DataBrowser<R> moduleId="..." columns={...} fetchData={...} />`.
4. The PrimeReact view is used by default; pass `usePrimeDataTable={false}` only to opt back into the legacy `TableView`.

## PrimeReact DataTable decisions

- **Reorderable columns**: disabled. The `ColumnsPanel` (drag-to-reorder) is the single source of truth.
- **Inline editing**: uses the legacy `CellContent` component (not PrimeReact's `editMode="cell"`) to preserve optimistic update + undo toast.
- **Column filters**: use PrimeReact's built-in `filter` + `filterMatchMode` (not the legacy `ColumnHeaderFilter`).
- **Frozen columns**: use Column `frozen` + `alignFrozen="left"`. The frozen width is computed dynamically.
- **Resizable columns**: `resizableColumns` + `columnResizeMode="fit"`. Widths are persisted only on `onColumnResizeEnd` (avoids per-pixel re-renders).
- **Virtualization**: `virtualScrollerOptions` with `itemSize` based on row height. Disabled when grouping or expansion is active (only enabled when `displayedRows.length > 100`).
- **Flex layout**: the `<DataTable>` carries the `g-db-table` class. `prime-datatable-gallium.css` makes `.p-datatable.g-db-table` a `flex: 1; min-height: 0` column so `scrollHeight="flex"` yields a bounded, internally-scrolling `.p-datatable-wrapper`. Without it the table grows to full content height and both infinite scroll and the footer paginator break.
- **Infinite scroll**: `scrollMode='infinite'` is driven by a scroll listener on `.p-datatable-wrapper` (calls `onLoadMore` near the bottom), not the orchestrator's `infiniteSentinelRef` (which Prime's internal scroll container makes unreachable). `virtualScrollerOptions.onLazyLoad` only covers the virtualized (>100 rows) case.
- **Pagination**: `scrollMode='paginate'` uses the DataTable's built-in `paginator` (`lazy` mode) with page-number links + first/last when `total` is known, falling back to first/prev/report/next when it isn't. The orchestrator's `goToPage` loads cursor pages sequentially up to the requested page. The shared footer `<Paginator>` is hidden when `usePrimeDataTable` is active (the legacy `TableView` still uses it). Note: in `lazy` paginate mode PrimeReact does not filter/sort client-side — those are driven by refetch.

## Kanban lane pagination

`useLanes` hook slices kanban lanes client-side by `pageSize`. Supports both button-based (`scrollMode='paginate'`) and infinite-sentinel (`scrollMode='infinite'`) lane loading. No backend changes needed.
