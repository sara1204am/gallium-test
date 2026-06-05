// ResourceTable — PrimeReact DataTable view per tmp/library/CLAUDE.md §8.3.
//
// Fully custom column templates rendered through the shared cell components.
// Selection is controlled by the shared Zustand store (`selectedIds`), sorting
// is controlled by the parent via `sort` / `onSortChange`, row click opens the
// detail modal, and the action column exposes View / Edit / Star / Delete.
// Large lists are virtualized via `virtualScrollerOptions`; loading renders
// skeleton rows and the empty state uses <EmptyState>.
'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import {
  DataTable,
  type DataTableSelectionMultipleChangeEvent,
  type DataTableSelectAllChangeEvent,
  type DataTableSortEvent,
} from 'primereact/datatable';
import { Column } from 'primereact/column';
import type { LibraryItem } from '@/lib/api/library';
import type { SortField } from '@/lib/library-constants';
import { deriveFormat, formatBytes } from '@/lib/resource-utils';
import { formatDate } from '@/lib/format/datetime';
import { useLibraryStore } from '@/store/library';
import { Skeleton } from '@/components/library/ui/Skeleton';
import { EmptyState } from '@/components/library/ui/EmptyState';
import { NameCell } from '@/components/library/cells/NameCell';
import { CategoryDot } from '@/components/library/cells/CategoryDot';
import { TagsRow } from '@/components/library/cells/TagsRow';
import { FormatBadge } from '@/components/library/cells/FormatBadge';
import { PopularityBar } from '@/components/library/cells/PopularityBar';
import { StarButton } from '@/components/library/cells/StarButton';

export type SortDir = 'asc' | 'desc';

/** Rows beyond this count switch the table to virtual scrolling. */
const VIRTUAL_THRESHOLD = 500;
/** Number of skeleton rows shown during the initial load. */
const SKELETON_ROWS = 7;

export interface ResourceTableProps {
  resources: LibraryItem[];
  loading: boolean;
  sort: { field: SortField; dir: SortDir };
  onSortChange: (field: SortField, dir: SortDir) => void;
  onRowClick: (item: LibraryItem) => void;
  onToggleStar: (item: LibraryItem) => void;
  onEdit: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
  onView: (item: LibraryItem) => void;
}

export function ResourceTable({
  resources,
  loading,
  sort,
  onSortChange,
  onRowClick,
  onToggleStar,
  onEdit,
  onDelete,
  onView,
}: ResourceTableProps) {
  const t = useTranslations('dashboardPages');
  const selectedIds = useLibraryStore((s) => s.selectedIds);
  const toggleSelect = useLibraryStore((s) => s.toggleSelect);
  const selectAll = useLibraryStore((s) => s.selectAll);
  const clearSelection = useLibraryStore((s) => s.clearSelection);

  // Bridge the store's Set<id> to PrimeReact's array-of-objects selection model.
  const selectedObjects = useMemo(
    () => resources.filter((r) => selectedIds.has(r.id)),
    [resources, selectedIds],
  );
  const allSelected = resources.length > 0 && resources.every((r) => selectedIds.has(r.id));

  function handleSelectionChange(e: DataTableSelectionMultipleChangeEvent<LibraryItem[]>) {
    const next = new Set((e.value ?? []).map((r) => r.id));
    // Reconcile per-row so we only touch ids whose selection state changed.
    for (const r of resources) {
      if (selectedIds.has(r.id) !== next.has(r.id)) toggleSelect(r.id);
    }
  }

  function handleSelectAllChange(e: DataTableSelectAllChangeEvent) {
    if (e.checked) selectAll(resources.map((r) => r.id));
    else clearSelection();
  }

  function handleSort(e: DataTableSortEvent) {
    if (!e.sortField) return;
    onSortChange(e.sortField as SortField, e.sortOrder === -1 ? 'desc' : 'asc');
  }

  // ── Column body templates ──────────────────────────────────────────────
  const nameBody = (item: LibraryItem) => <NameCell item={item} />;
  const categoryBody = (item: LibraryItem) => <CategoryDot category={item.categoryCt} />;
  const tagsBody = (item: LibraryItem) => <TagsRow tags={item.tags} max={2} />;
  const dateAddedBody = (item: LibraryItem) => (
    <span style={{ fontSize: 12, color: 'var(--lib-fg-muted)', whiteSpace: 'nowrap' }}>{formatDate(item.createdAt)}</span>
  );
  const lastAccessBody = (item: LibraryItem) => (
    <span style={{ fontSize: 12, color: 'var(--lib-fg-muted)', whiteSpace: 'nowrap' }}>
      {item.lastAccessed ? formatDate(item.lastAccessed) : t('library.columns.never')}
    </span>
  );
  const sizeBody = (item: LibraryItem) => (
    <span style={{ fontSize: 12, color: 'var(--lib-fg-muted)', whiteSpace: 'nowrap' }}>{formatBytes(item.fileSize)}</span>
  );
  const formatBody = (item: LibraryItem) => <FormatBadge format={deriveFormat(item.fileName, item.fileMime)} />;
  const popularityBody = (item: LibraryItem) => <PopularityBar item={item} />;

  const actionsBody = (item: LibraryItem) => (
    <div className="lib-row-actions" style={{ display: 'flex', gap: 1 }} onClick={(e) => e.stopPropagation()}>
      <Button
        icon="pi pi-eye"
        rounded
        text
        size="small"
        severity="secondary"
        aria-label={t('library.actions.view')}
        tooltip={t('library.actions.view')}
        onClick={() => onView(item)}
        style={{ width: '1.85rem', height: '1.85rem' }}
      />
      <Button
        icon="pi pi-pencil"
        rounded
        text
        size="small"
        severity="secondary"
        aria-label={t('library.actions.edit')}
        tooltip={t('library.actions.edit')}
        onClick={() => onEdit(item)}
        style={{ width: '1.85rem', height: '1.85rem' }}
      />
      <StarButton active={item.favorited} onClick={() => onToggleStar(item)} label={t('library.actions.star')} />
      <Button
        icon="pi pi-trash"
        rounded
        text
        size="small"
        severity="danger"
        aria-label={t('library.actions.delete')}
        tooltip={t('library.actions.delete')}
        onClick={() => onDelete(item)}
        style={{ width: '1.85rem', height: '1.85rem' }}
      />
    </div>
  );

  // ── Loading skeleton ─────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ border: '1px solid var(--lib-border)', borderRadius: 'var(--lib-radius-xl)', overflow: 'hidden', background: 'var(--lib-surface)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 780 }}>
          <thead style={{ background: 'var(--lib-surface-2)' }}>
            <tr style={{ borderBottom: '1px solid var(--lib-border)' }}>
              <th scope="col" style={{ width: 40, padding: '9px 12px' }} aria-label={t('library.columns.select')} />
              {(
                [
                  [t('library.columns.name'), undefined],
                  [t('library.columns.category'), 120],
                  [t('library.columns.tags'), 148],
                  [t('library.columns.dateAdded'), 106],
                  [t('library.columns.lastAccess'), 106],
                  [t('library.columns.size'), 78],
                  [t('library.columns.format'), 66],
                  [t('library.columns.popularity'), 92],
                ] as const
              ).map(([label, w]) => (
                <th
                  key={label}
                  scope="col"
                  style={{
                    padding: '9px 12px',
                    textAlign: 'start',
                    fontSize: 10.5,
                    fontWeight: 800,
                    color: 'var(--lib-fg-subtle)',
                    letterSpacing: '.06em',
                    textTransform: 'uppercase',
                    width: w,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label}
                </th>
              ))}
              <th scope="col" style={{ width: 124, padding: '9px 12px' }} aria-label={t('library.columns.actions')} />
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton rows, never reordered
              <tr key={i} style={{ borderBottom: '1px solid var(--lib-border)' }}>
                <td style={{ padding: '13px 12px' }}>
                  <Skeleton width={14} height={14} radius={3} />
                </td>
                {[75, 60, 80, 50, 50, 40, 40, 60].map((w, j) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton cells, never reordered
                  <td key={j} style={{ padding: '13px 12px' }}>
                    <Skeleton width={`${w}%`} height={12} />
                  </td>
                ))}
                <td style={{ padding: '13px 12px' }}>
                  <Skeleton width={80} height={12} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const virtualize = resources.length > VIRTUAL_THRESHOLD;

  return (
    <div
      className="lib-dt"
      style={{
        border: '1px solid var(--lib-border)',
        borderRadius: 'var(--lib-radius-xl)',
        overflow: 'hidden',
        background: 'var(--lib-surface)',
        // Bound the height so `scrollHeight="flex"` scrolls the body and keeps
        // the header sticky, instead of the table growing and scrolling the page.
        width: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <style>{`
        .lib-dt .p-datatable-tbody > tr .lib-row-actions { opacity: 0.45; transition: opacity .15s; }
        .lib-dt .p-datatable-tbody > tr:hover .lib-row-actions { opacity: 1; }
        .lib-dt .p-datatable { display: flex; flex-direction: column; flex: 1; min-height: 0; }
        .lib-dt .p-datatable-wrapper { flex: 1; min-height: 0; overflow: auto; }
        /* Sticky header (PrimeReact scrollable) — opaque bg so rows don't bleed through. */
        .lib-dt .p-datatable-thead > tr > th { background: var(--lib-surface-2); }
      `}</style>
      <DataTable
        value={resources}
        dataKey="id"
        size="small"
        scrollable
        scrollHeight="flex"
        rowHover
        tableStyle={{ minWidth: 780 }}
        selectionMode="multiple"
        selection={selectedObjects}
        onSelectionChange={handleSelectionChange}
        selectAll={allSelected}
        onSelectAllChange={handleSelectAllChange}
        onRowClick={(e) => onRowClick(e.data as LibraryItem)}
        sortField={sort.field}
        sortOrder={sort.dir === 'desc' ? -1 : 1}
        onSort={handleSort}
        removableSort
        emptyMessage={
          <EmptyState icon="folder" title={t('library.empty.title')} description={t('library.empty.description')} />
        }
        {...(virtualize
          ? { virtualScrollerOptions: { itemSize: 54, numToleratedItems: 12 } }
          : {})}
      >
        <Column selectionMode="multiple" headerStyle={{ width: 40 }} bodyStyle={{ width: 40 }} />
        <Column field="name" header={t('library.columns.name')} body={nameBody} sortable style={{ minWidth: 280 }} />
        <Column header={t('library.columns.category')} body={categoryBody} style={{ width: 120 }} />
        <Column header={t('library.columns.tags')} body={tagsBody} style={{ width: 148 }} />
        <Column
          field="dateAdded"
          header={t('library.columns.dateAdded')}
          body={dateAddedBody}
          sortable
          style={{ width: 106 }}
        />
        <Column
          field="lastAccessed"
          header={t('library.columns.lastAccess')}
          body={lastAccessBody}
          sortable
          style={{ width: 106 }}
        />
        <Column field="size" header={t('library.columns.size')} body={sizeBody} sortable style={{ width: 78 }} />
        <Column header={t('library.columns.format')} body={formatBody} style={{ width: 66 }} />
        <Column
          field="viewCount"
          header={t('library.columns.popularity')}
          body={popularityBody}
          sortable
          style={{ width: 92 }}
        />
        <Column
          header={t('library.columns.actions')}
          body={actionsBody}
          style={{ width: 124 }}
          frozen
          alignFrozen="right"
        />
      </DataTable>
    </div>
  );
}
