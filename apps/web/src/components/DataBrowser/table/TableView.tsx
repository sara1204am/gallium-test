'use client';

import { useTranslations } from 'next-intl';
import { Fragment, type ReactNode, type RefObject } from 'react';
import { formatCount } from '@/lib/format/datetime';
import type { BrowserColumn, Row, RowAction, RowHighlightRule, SummaryConfig } from '../types';
import { cl } from '../styles';
import { ColumnHeaderFilter } from '../toolbar/ColumnHeaderFilter';
import { CellContent } from './CellContent';
import { ExpandedDetail } from './ExpandedDetail';
import { SummaryRow } from './SummaryRow';

// ─── Table view (header, body, grouping, summary, states) ──────────────────────

type TableItem<R extends Row> =
  | { kind: 'group'; group: { value: string; rows: R[] } }
  | { kind: 'row'; row: R };

interface TableViewProps<R extends Row> {
  title?: string;
  moduleId: string;
  density: 'compact' | 'normal' | 'comfortable';
  rowKey: keyof R;
  // columns
  pinnedCols: BrowserColumn<R>[];
  unpinnedCols: BrowserColumn<R>[];
  visibleCols: BrowserColumn<R>[];
  colSpan: number;
  // rows
  displayedRows: R[];
  tableItems: TableItem<R>[];
  virtualRows: R[];
  // selection / sort
  sort?: { field: string; dir: 'asc' | 'desc' };
  toggleSort: (field: string) => void;
  selected: Set<string>;
  allSelected: boolean;
  toggleRow: (id: string) => void;
  toggleAll: () => void;
  // flags
  hasCheckboxCol: boolean;
  hasExpandableRows: boolean;
  rowActions?: RowAction<R>[];
  highlightRules: RowHighlightRule<R>[];
  loading: boolean;
  isEmpty: boolean;
  error: string | null;
  // infinite scroll
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  infiniteSentinelRef?: RefObject<HTMLDivElement | null>;
  // row pinning
  pinnedIds?: Set<string>;
  onTogglePin?: (id: string) => void;
  // per-column header filters
  colFilters?: Record<string, unknown>;
  onColFilter?: (key: string, value: unknown) => void;
  // stale data indicator
  isStale?: boolean;
  // virtual
  enableVirtual: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  paddingTop: number;
  paddingBottom: number;
  rowHeight: number;
  // grouping
  collapsedGroups: Set<string>;
  setCollapsedGroups: (updater: (prev: Set<string>) => Set<string>) => void;
  // expansion
  expandedRows: Set<string>;
  setExpandedRows: (updater: (prev: Set<string>) => Set<string>) => void;
  renderExpandedRow?: (row: R) => ReactNode;
  // summary
  summaryRow?: SummaryConfig<R> | boolean;
  summaryRowVisible: boolean;
  summaryCells: Map<string, ReactNode>;
  // inline editing
  editingCell: { rowId: string; field: string } | null;
  editValue: string;
  setEditValue: (v: string) => void;
  startEdit: (rowId: string, field: string, value: unknown) => void;
  commitEdit: (rowId: string, field: string) => Promise<void>;
  cancelEdit: () => void;
  hasOnUpdate: boolean;
  // interactions
  onRowClick?: (row: R) => void;
  startColumnResize: (e: React.MouseEvent, key: string) => void;
  setContextMenu: (v: { x: number; y: number; row: R } | null) => void;
  setOpenMenu: (updater: (prev: { id: string; x: number; y: number } | null) => { id: string; x: number; y: number } | null) => void;
  // states
  emptyState: ReactNode;
  onRetry: () => void;
}

export function TableView<R extends Row>({
  title,
  moduleId,
  density,
  rowKey,
  pinnedCols,
  unpinnedCols,
  visibleCols,
  colSpan,
  displayedRows,
  tableItems,
  virtualRows,
  sort,
  toggleSort,
  selected,
  allSelected,
  toggleRow,
  toggleAll,
  hasCheckboxCol,
  hasExpandableRows,
  rowActions,
  highlightRules,
  loading,
  isEmpty,
  error,
  loadingMore,
  hasMore,
  onLoadMore,
  infiniteSentinelRef,
  pinnedIds,
  onTogglePin,
  colFilters,
  onColFilter,
  isStale,
  enableVirtual,
  containerRef,
  paddingTop,
  paddingBottom,
  rowHeight,
  collapsedGroups,
  setCollapsedGroups,
  expandedRows,
  setExpandedRows,
  renderExpandedRow,
  summaryRow,
  summaryRowVisible,
  summaryCells,
  editingCell,
  editValue,
  setEditValue,
  startEdit,
  commitEdit,
  cancelEdit,
  hasOnUpdate,
  onRowClick,
  startColumnResize,
  setContextMenu,
  setOpenMenu,
  emptyState,
  onRetry,
}: TableViewProps<R>) {
  const t = useTranslations('dataBrowser');

  // Sticky-left offset for pinned columns: checkbox (42px) + expand chevron (30px).
  const pinnedLeftOffset = (hasCheckboxCol ? 42 : 0) + (hasExpandableRows ? 30 : 0);

  const renderHeaderCol = (col: BrowserColumn<R>, pinned: boolean) => (
    <th
      key={col.key}
      className={pinned ? `${cl.th} sticky z-[4]` : cl.th}
      style={{
        width: col.width,
        minWidth: col.minWidth,
        maxWidth: col.maxWidth,
        cursor: col.sortable ? 'pointer' : 'default',
        ...(pinned ? { left: pinnedLeftOffset, background: 'var(--g-surface-2)' } : null),
      }}
      onClick={col.sortable ? () => toggleSort(col.key) : undefined}
      aria-sort={col.sortable ? (sort?.field === col.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
    >
      <span className={cl.thInner}>
        {col.header}
        {sort?.field === col.key && (
          <span className={cl.sortArrow}>{sort.dir === 'asc' ? ' ↑' : ' ↓'}</span>
        )}
        {onColFilter && col.filterable && (
          <ColumnHeaderFilter
            column={col as BrowserColumn}
            value={colFilters?.[col.key]}
            onChange={(v) => onColFilter(col.key, v)}
            rows={displayedRows}
          />
        )}
      </span>
      {col.resizable !== false && (
        <button
          type="button"
          className={cl.resizeHandle}
          onMouseDown={(e) => startColumnResize(e, col.key)}
          aria-label={t('column.resizeAriaLabel', { column: col.header })}
        />
      )}
    </th>
  );

  return (
    <div
      ref={enableVirtual ? containerRef : undefined}
      className={cl.tableWrap}
      style={{ position: 'relative' }}
      onScroll={
        hasMore && onLoadMore
          ? (e) => {
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 120 && !loadingMore) {
                onLoadMore();
              }
            }
          : undefined
      }
    >
      {isStale && <div className="g-stalebar" />}
      {loading && (
        <div
          role="status"
          aria-label={t('loadingAriaLabel')}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, zIndex: 10, background: 'var(--g-surface)', overflow: 'hidden', borderRadius: '2px 2px 0 0' }}
        >
          <div style={{ height: '100%', width: '60%', background: 'var(--g-primary)', borderRadius: 2, animation: 'databrowser-progress 1.2s ease-in-out infinite' }} />
        </div>
      )}
      <table className={[cl.table, cl[`table_${density}`]].join(' ')} aria-busy={loading}>
        <caption className="sr-only">
          {title ?? moduleId} — {t('tableCaption', { count: displayedRows.length })}
        </caption>
        <thead>
          <tr>
            {hasCheckboxCol && (
              <th className={cl.thCheck}>
                {displayedRows.length > 0 && (
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label={t('bulk.selectAllAriaLabel')}
                  />
                )}
              </th>
            )}
            {hasExpandableRows && <th className={cl.thCheck} aria-label={t('expand.columnAriaLabel')} />}
            {pinnedCols.map((col) => renderHeaderCol(col, true))}
            {unpinnedCols.map((col) => renderHeaderCol(col, false))}
            {(rowActions || onTogglePin) && <th className={cl.th} />}
          </tr>
        </thead>
        <tbody>
          {enableVirtual && paddingTop > 0 && (
            <tr>
              <td style={{ height: paddingTop, padding: 0 }} colSpan={colSpan} />
            </tr>
          )}

          {(enableVirtual ? virtualRows.map((row) => ({ kind: 'row' as const, row })) : tableItems).map((item) => {
            if (item.kind === 'group') {
              const { group } = item;
              return (
                <tr key={`group-${group.value}`} className={cl.groupRow} style={{ background: 'var(--g-surface-2)' }}>
                  <td colSpan={colSpan} className={cl.groupCell} style={{ background: 'var(--g-surface-2)' }}>
                    <button
                      type="button"
                      className={cl.groupToggle}
                      onClick={() => {
                        setCollapsedGroups((prev) => {
                          const next = new Set(prev);
                          if (next.has(group.value)) next.delete(group.value);
                          else next.add(group.value);
                          return next;
                        });
                      }}
                      aria-expanded={!collapsedGroups.has(group.value)}
                    >
                      {collapsedGroups.has(group.value) ? '▸' : '▾'} {group.value}
                    </button>
                    <span className={cl.groupCount}>{formatCount(group.rows.length)}</span>
                  </td>
                </tr>
              );
            }
            const { row } = item;
            const id = String(row[rowKey]);
            const isSelected = selected.has(id);
            const isExpanded = expandedRows.has(id);
            const highlight = highlightRules.find((rule) => rule.predicate(row));
            return (
              <Fragment key={id}>
                <tr
                  className={[
                    cl.tr,
                    isSelected ? cl.trSelected : '',
                    highlight?.className ?? '',
                    '',
                    onRowClick ? 'cursor-pointer' : 'cursor-default',
                  ].join(' ')}
                  style={{ ...(enableVirtual ? { height: rowHeight } : undefined), ...highlight?.style }}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onContextMenu={rowActions ? (e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY, row });
                  } : undefined}
                >
                  {hasCheckboxCol && (
                    <td
                      className={cl.tdCheck}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRow(id)}
                        aria-label={t('bulk.selectRowAriaLabel')}
                      />
                    </td>
                  )}
                  {hasExpandableRows && (
                    <td className={cl.tdCheck} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={cl.expandBtn}
                        onClick={() => {
                          setExpandedRows((prev) => {
                            const next = new Set(prev);
                            if (next.has(id)) next.delete(id);
                            else next.add(id);
                            return next;
                          });
                        }}
                        aria-expanded={isExpanded}
                        aria-label={isExpanded ? t('expand.collapseAriaLabel') : t('expand.expandAriaLabel')}
                      >
                        {isExpanded ? '▾' : '▸'}
                      </button>
                    </td>
                  )}
                  {pinnedCols.map((col) => (
                    <td
                      key={col.key}
                      className={[cl.td, 'sticky z-[1] overflow-hidden whitespace-nowrap text-ellipsis'].join(' ')}
                      style={{
                        left: pinnedLeftOffset,
                        maxWidth: col.maxWidth ?? col.width ?? 200,
                        background: isSelected ? 'var(--g-primary-soft)' : 'var(--g-surface)',
                      }}
                      onClick={col.disableCellEvents ? (e) => e.stopPropagation() : undefined}
                    >
                      <CellContent
                        row={row}
                        col={col}
                        rowId={id}
                        editingCell={editingCell}
                        editValue={editValue}
                        setEditValue={setEditValue}
                        onStartEdit={startEdit}
                        onCommitEdit={commitEdit}
                        onCancelEdit={cancelEdit}
                        hasOnUpdate={hasOnUpdate}
                      />
                    </td>
                  ))}
                  {unpinnedCols.map((col) => (
                    <td
                      key={col.key}
                      className={[cl.td, 'overflow-hidden whitespace-nowrap text-ellipsis'].join(' ')}
                      style={{ maxWidth: col.maxWidth ?? col.width ?? 200 }}
                      onClick={col.disableCellEvents ? (e) => e.stopPropagation() : undefined}
                    >
                      <CellContent
                        row={row}
                        col={col}
                        rowId={id}
                        editingCell={editingCell}
                        editValue={editValue}
                        setEditValue={setEditValue}
                        onStartEdit={startEdit}
                        onCommitEdit={commitEdit}
                        onCancelEdit={cancelEdit}
                        hasOnUpdate={hasOnUpdate}
                      />
                    </td>
                  ))}
                  {(rowActions || onTogglePin) && (
                    <td
                      className={cl.tdAction}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onTogglePin && (() => {
                        const isPinned = pinnedIds?.has(id) ?? false;
                        return (
                          <button
                            type="button"
                            className={`g-rowbtn${isPinned ? ' pinned' : ''}`}
                            title={isPinned ? t('pin.unpinRow') : t('pin.pinRow')}
                            aria-label={isPinned ? t('pin.unpinRow') : t('pin.pinRow')}
                            aria-pressed={isPinned}
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(id);
                            }}
                          >
                            <span
                              className={`pi ${isPinned ? 'pi-bookmark-fill' : 'pi-bookmark'}`}
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })()}
                      {rowActions && (
                        <button
                          type="button"
                          className={cl.menuBtn}
                          aria-label={t('rowActionsAriaLabel')}
                          onClick={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setOpenMenu((prev) =>
                              prev?.id === id
                                ? null
                                : { id, x: rect.right - 140, y: rect.bottom + 4 }
                            );
                          }}
                        >
                          ⋮
                        </button>
                      )}
                    </td>
                  )}
                </tr>
                {hasExpandableRows && isExpanded && (
                  <ExpandedDetail row={row} colSpan={colSpan} columns={visibleCols} renderExpandedRow={renderExpandedRow} />
                )}
              </Fragment>
            );
          })}

          {enableVirtual && paddingBottom > 0 && (
            <tr>
              <td style={{ height: paddingBottom, padding: 0 }} colSpan={colSpan} />
            </tr>
          )}

          {loadingMore &&
            [0, 1, 2].map((i) => (
              <tr key={`skeleton-${i}`} aria-hidden>
                {hasCheckboxCol && (
                  <td className={cl.tdCheck}>
                    <div className="animate-pulse" style={{ width: 16, height: 16, borderRadius: 3, background: 'var(--g-border-2)' }} />
                  </td>
                )}
                {hasExpandableRows && <td className={cl.tdCheck} />}
                {[...pinnedCols, ...unpinnedCols].map((col, ci) => (
                  <td key={col.key} className={cl.td}>
                    <div
                      className="animate-pulse"
                      style={{ height: 12, borderRadius: 4, background: 'var(--g-border-2)', width: `${[70, 55, 45, 60, 40][(i + ci) % 5]}%` }}
                    />
                  </td>
                ))}
                {(rowActions || onTogglePin) && <td className={cl.tdAction} />}
              </tr>
            ))}

          {summaryRow && summaryRowVisible && displayedRows.length > 0 && (
            <SummaryRow
              summaryRow={summaryRow}
              visibleCols={visibleCols}
              summaryCells={summaryCells}
              hasCheckboxCol={hasCheckboxCol}
              hasExpandableRows={hasExpandableRows}
              hasRowActions={!!rowActions || !!onTogglePin}
            />
          )}

          {isEmpty && (
            <tr>
              <td colSpan={colSpan} className={cl.emptyCell}>
                {emptyState}
              </td>
            </tr>
          )}

          {!loading && !isEmpty && error && (
            <tr>
              <td colSpan={colSpan} className={cl.errorCell} role="alert">
                {error}
                <button
                  type="button"
                  onClick={onRetry}
                  className={cl.retryInlineBtn}
                >
                  {t('retry')}
                </button>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {infiniteSentinelRef && (
        <div ref={infiniteSentinelRef} className="g-loadmore">
          {loadingMore ? t('loadingEllipsis') : !hasMore ? t('infiniteAllLoaded') : ''}
        </div>
      )}
    </div>
  );
}
