'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import type { BrowserColumn, Row, RowAction } from '../types';
import { BackToTop, useScrollBackTop } from './scrollBackTop';

// A kanban lane's scrollable body with its own back-to-top button. The wrapper
// (`.g-lane-top-wrap`) is the non-scrolling positioned parent so the absolute
// back-to-top anchor stays put while the body scrolls.
function LaneScroll({ children }: { children: ReactNode }) {
  const { ref, show, onScroll, toTop } = useScrollBackTop(160);
  return (
    <div className="g-lane-top-wrap">
      <div ref={ref} onScroll={onScroll} className="g-lane-body">
        {children}
      </div>
      <BackToTop show={show} onClick={toTop} variant="lane" />
    </div>
  );
}

interface Props<R extends Row> {
  rows: R[];
  columns: BrowserColumn<R>[];
  rowKey: keyof R;
  groupBy: string;
  rowActions?: RowAction<R>[];
  /**
   * Explicit, ordered lane set supplied by the parent. When provided, all lanes
   * render even if the loaded rows only contain a subset of values (avoids the
   * single-column collapse under server-side pagination/filtering).
   */
  lanes?: { value: string; label?: string }[];
  onUpdate?: (id: string, updates: Partial<R>) => Promise<void>;
  onRowClick?: (row: R) => void;
  emptyNode?: ReactNode;
  /** For lane pagination: whether there are more lanes to show */
  hasMoreLanes?: boolean;
  /** For lane pagination: callback to load more lanes */
  loadMoreLanes?: () => void;
  /** Current scroll mode (determines paginate vs infinite lane loading) */
  scrollMode?: 'paginate' | 'infinite';
  /** For per-lane infinite scroll: fetch next page of rows */
  onLoadMore?: () => void;
}

/** Lane dot color keyed by lowercased lane value; neutral fallback for others. */
const LANE_COLOR: Record<string, string> = {
  active: '#16a34a',
  inactive: '#9ca3af',
  pending: '#d97706',
  suspended: '#dc2626',
};

function laneColor(laneVal: string): string {
  return LANE_COLOR[laneVal.toLowerCase()] ?? 'var(--g-muted)';
}

export function KanbanView<R extends Row>({
  rows,
  columns,
  rowKey,
  groupBy,
  rowActions,
  lanes,
  onUpdate,
  onRowClick,
  emptyNode,
  hasMoreLanes,
  loadMoreLanes,
  scrollMode,
  onLoadMore,
}: Props<R>) {
  const t = useTranslations('dataBrowser');
  const toast = useToast();
  // Track optimistic overrides so drag updates render instantly
  const [overrides, setOverrides] = useState<Map<string, Partial<R>>>(new Map());
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const dragIdRef = useRef<string | null>(null);

  const displayRows = useMemo(
    () =>
      rows.map((r) => {
        const id = String(r[rowKey]);
        const ov = overrides.get(id);
        return ov ? { ...r, ...ov } : r;
      }),
    [rows, overrides, rowKey],
  );

  const laneValues = useMemo<{ value: string; label: string }[]>(() => {
    // Explicit lane set from the parent: render all known lanes in order, then
    // append any unexpected distinct groupBy values present in the rows.
    if (lanes && lanes.length) {
      const seen = new Set<string>();
      const out: { value: string; label: string }[] = [];
      for (const l of lanes) {
        if (seen.has(l.value)) continue;
        seen.add(l.value);
        out.push({ value: l.value, label: l.label ?? l.value });
      }
      for (const r of displayRows) {
        const v = String(r[groupBy] ?? 'Unknown');
        if (!seen.has(v)) {
          seen.add(v);
          out.push({ value: v, label: v });
        }
      }
      return out;
    }
    // Fallback: derive lanes from distinct values present in the rows.
    const seen = new Set<string>();
    const vals: { value: string; label: string }[] = [];
    for (const r of displayRows) {
      const v = String(r[groupBy] ?? 'Unknown');
      if (!seen.has(v)) {
        seen.add(v);
        vals.push({ value: v, label: v });
      }
    }
    return vals.length ? vals : [{ value: 'Unknown', label: 'Unknown' }];
  }, [displayRows, groupBy, lanes]);

  // Generic field mapping: title = first column (skip the lane/groupBy column);
  // subtitle = next column; chip columns = the two after that.
  const dataCols = columns.filter((c) => c.key !== groupBy);
  const titleCol = dataCols[0];
  const subtitleCol = dataCols[1];
  const chipCols = dataCols.slice(2, 4);

  function onDragStart(id: string) {
    dragIdRef.current = id;
  }

  async function onDrop(laneValue: string) {
    const id = dragIdRef.current;
    dragIdRef.current = null;
    if (!id || !onUpdate) return;
    setOverrides((prev) => new Map(prev).set(id, { [groupBy]: laneValue } as Partial<R>));
    try {
      await onUpdate(id, { [groupBy]: laneValue } as Partial<R>);
      toast.success(t('saveToast.saved'));
    } catch (err) {
      setOverrides((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
      toast.error(t('saveToast.saveError'), err instanceof Error ? err.message : undefined);
    }
  }

  // Only short-circuit to the empty node when there are no rows AND the parent
  // did not supply an explicit lane set. With explicit lanes we still render the
  // (empty) lanes so the board structure stays visible.
  if (rows.length === 0 && !(lanes && lanes.length)) {
    return <div style={s.emptyWrap}>{emptyNode ?? <p style={s.emptyText}>{t('noResults')}</p>}</div>;
  }

  return (
    <div className="g-lanes-scroll">
      <div className="g-lanes" style={{ gridTemplateColumns: `repeat(${laneValues.length}, minmax(280px, 1fr))` }}>
        {laneValues.map((lane) => {
          const color = laneColor(lane.value);
          const laneRows = displayRows.filter((r) => String(r[groupBy] ?? 'Unknown') === lane.value);
          return (
            <div key={lane.value} className="g-lane" onDragOver={(e) => e.preventDefault()} onDrop={() => void onDrop(lane.value)}>
              <div className="g-lane-head">
                <span className="g-lane-dot" style={{ background: color }} />
                <span style={{ textTransform: 'capitalize', flex: '1 1 auto' }}>{lane.label ?? lane.value}</span>
                <span className="g-lane-count">{laneRows.length}</span>
              </div>

              <LaneScroll>
                {laneRows.map((row) => {
                  const id = String(row[rowKey]);
                  const titleNode: ReactNode = titleCol
                    ? titleCol.render
                      ? titleCol.render(row[titleCol.key], row)
                      : String(row[titleCol.key] ?? id)
                    : id;
                  const subtitleNode: ReactNode | null = subtitleCol
                    ? subtitleCol.render
                      ? subtitleCol.render(row[subtitleCol.key], row)
                      : String(row[subtitleCol.key] ?? '')
                    : null;
                  const actions = rowActions?.filter((a) => !a.hidden?.(row)) ?? [];
                  return (
                    <div
                      key={id}
                      className="g-kcard"
                      draggable={!!onUpdate}
                      onDragStart={() => onDragStart(id)}
                      style={{ cursor: onUpdate ? 'grab' : onRowClick ? 'pointer' : 'default' }}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                    >
                      <div className="g-kcard-top">
                        <span className="g-kcard-name" title={typeof titleNode === 'string' ? titleNode : undefined}>
                          {titleNode}
                        </span>
                        {actions.length > 0 && (
                          <div style={{ position: 'relative', flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="g-rowbtn"
                              aria-label={t('rowActionsAriaLabel')}
                              aria-haspopup="menu"
                              aria-expanded={openMenu === id}
                              onClick={() => setOpenMenu(openMenu === id ? null : id)}
                            >
                              <span aria-hidden>⋮</span>
                            </button>
                            {openMenu === id && (
                              <>
                                <div style={s.menuBackdrop} onClick={() => setOpenMenu(null)} />
                                <div className="g-menu" role="menu" style={{ top: '100%', right: 0 }}>
                                  {actions.map((a) => (
                                    <button
                                      key={a.label}
                                      type="button"
                                      role="menuitem"
                                      className={`g-menu-item${a.danger ? ' danger' : ''}`}
                                      disabled={a.disabled?.(row)}
                                      onClick={() => {
                                        void a.onClick(row);
                                        setOpenMenu(null);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Escape') setOpenMenu(null);
                                      }}
                                    >
                                      {a.label}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                      {subtitleNode != null && subtitleNode !== '' && <div className="g-kcard-meta">{subtitleNode}</div>}
                      {chipCols.length > 0 && (
                        <div className="g-kcard-chips">
                          {chipCols.map((col) => {
                            const val = col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '');
                            if (val == null || val === '') return null;
                            return (
                              <span key={col.key} className="g-tag g-tag-outline">
                                {val}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
                {laneRows.length === 0 && <div style={s.emptyLane}>{t('noResults')}</div>}
              </LaneScroll>
            </div>
          );
        })}
      </div>

      {/* Lane pagination */}
      {hasMoreLanes && loadMoreLanes && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '16px 0' }}>
          {scrollMode === 'infinite' ? (
            <div
              ref={(el) => {
                if (!el) return;
                const obs = new IntersectionObserver(
                  (entries: IntersectionObserverEntry[]) => {
                    if (entries[0]?.isIntersecting) loadMoreLanes();
                  },
                  { rootMargin: '200px' },
                );
                obs.observe(el);
                return () => obs.disconnect();
              }}
              style={{ color: 'var(--g-muted)', fontSize: 13, padding: 8 }}
            >
              Loading more...
            </div>
          ) : (
            <button type="button" onClick={loadMoreLanes} className="g-btn g-btn-secondary g-btn-sm">
              Load more lanes
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  menuBackdrop: { position: 'fixed', inset: 0, zIndex: 50 },
  emptyLane: { fontSize: 12.5, color: 'var(--g-subtle)', textAlign: 'center', padding: '16px 0' },
  emptyWrap: { display: 'flex', justifyContent: 'center', padding: '48px 0' },
  emptyText: { color: 'var(--g-muted)', fontSize: 14, margin: 0 },
};
