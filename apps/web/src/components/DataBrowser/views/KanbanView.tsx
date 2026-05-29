'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { BrowserColumn, Row, RowAction } from '../types';

interface Props<R extends Row> {
  rows: R[];
  columns: BrowserColumn<R>[];
  rowKey: keyof R;
  groupBy: string;
  rowActions?: RowAction<R>[];
  onUpdate?: (id: string, updates: Partial<R>) => Promise<void>;
  onRowClick?: (row: R) => void;
  emptyNode?: ReactNode;
}

/** Prototype lane palette keyed by lowercased lane value; neutral fallback for others. */
interface LanePalette {
  bg: string;
  border: string;
  color: string;
}
const LANE_PALETTE: Record<string, LanePalette> = {
  active: { bg: '#f0fdf4', border: '#bbf7d0', color: '#16a34a' },
  inactive: { bg: '#f9fafb', border: '#e5e7eb', color: '#6b7280' },
  pending: { bg: '#fffbeb', border: '#fde68a', color: '#d97706' },
  suspended: { bg: '#fef2f2', border: '#fecaca', color: '#dc2626' },
};
const NEUTRAL_PALETTE: LanePalette = {
  bg: 'var(--color-surface)',
  border: 'var(--color-border)',
  color: 'var(--color-muted)',
};

function palette(laneVal: string): LanePalette {
  return LANE_PALETTE[laneVal.toLowerCase()] ?? NEUTRAL_PALETTE;
}

export function KanbanView<R extends Row>({
  rows,
  columns,
  rowKey,
  groupBy,
  rowActions,
  onUpdate,
  onRowClick,
  emptyNode,
}: Props<R>) {
  const t = useTranslations('dataBrowser');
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

  const laneValues = useMemo(() => {
    const seen = new Set<string>();
    const vals: string[] = [];
    for (const r of displayRows) {
      const v = String(r[groupBy] ?? 'Unknown');
      if (!seen.has(v)) {
        seen.add(v);
        vals.push(v);
      }
    }
    return vals.length ? vals : ['Unknown'];
  }, [displayRows, groupBy]);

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
    } catch {
      setOverrides((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    }
  }

  if (rows.length === 0) {
    return <div style={s.emptyWrap}>{emptyNode ?? <p style={s.emptyText}>{t('noResults')}</p>}</div>;
  }

  return (
    <div style={s.board}>
      {laneValues.map((laneVal) => {
        const pal = palette(laneVal);
        const laneRows = displayRows.filter((r) => String(r[groupBy] ?? 'Unknown') === laneVal);
        return (
          <div
            key={laneVal}
            style={s.lane}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => void onDrop(laneVal)}
          >
            <div
              style={{ ...s.laneHeader, background: pal.bg, border: `1px solid ${pal.border}`, borderBottom: 'none' }}
            >
              <span style={{ ...s.laneDot, background: pal.color }} />
              <span style={{ ...s.laneTitle, color: pal.color }}>{laneVal}</span>
              <span style={{ ...s.laneCount, background: pal.color }}>{laneRows.length}</span>
            </div>

            <ul style={{ ...s.cards, border: `1px solid ${pal.border}`, borderTop: 'none' }}>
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
                  <li
                    key={id}
                    draggable={!!onUpdate}
                    onDragStart={() => onDragStart(id)}
                    style={{ ...s.card, borderBottom: `1px solid ${pal.border}`, cursor: onUpdate ? 'grab' : onRowClick ? 'pointer' : 'default' }}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = pal.bg;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'var(--color-bg)';
                    }}
                  >
                    <div style={s.cardRow}>
                      <div style={s.cardMain}>
                        <div style={s.cardTitle} title={typeof titleNode === 'string' ? titleNode : undefined}>
                          {titleNode}
                        </div>
                        {subtitleNode != null && subtitleNode !== '' && (
                          <div style={s.cardSubtitle}>{subtitleNode}</div>
                        )}
                        {chipCols.length > 0 && (
                          <div style={s.chipRow}>
                            {chipCols.map((col) => {
                              const val = col.render
                                ? col.render(row[col.key], row)
                                : String(row[col.key] ?? '');
                              if (val == null || val === '') return null;
                              return (
                                <span key={col.key} style={s.chip}>
                                  {val}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      {actions.length > 0 && (
                        <div style={s.menuWrap} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            style={s.actionsBtn}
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
                              <div style={s.menu} role="menu">
                                {actions.map((a) => (
                                  <button
                                    key={a.label}
                                    type="button"
                                    role="menuitem"
                                    disabled={a.disabled?.(row)}
                                    onClick={() => {
                                      void a.onClick(row);
                                      setOpenMenu(null);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setOpenMenu(null);
                                    }}
                                    style={{
                                      ...s.menuItem,
                                      color: a.danger ? 'var(--color-danger)' : 'var(--color-fg)',
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = 'var(--color-surface)';
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = 'none';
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
                  </li>
                );
              })}
              {laneRows.length === 0 && <li style={s.emptyLane}>{t('noResults')}</li>}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  board: {
    display: 'flex',
    gap: 12,
    overflowX: 'auto',
    minWidth: 640,
    minHeight: 400,
    padding: '12px 0',
    alignItems: 'flex-start',
  },
  lane: { flex: '1 1 0', minWidth: 180, display: 'flex', flexDirection: 'column' },
  laneHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 12px',
    borderRadius: 'var(--radius) var(--radius) 0 0',
  },
  laneDot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 },
  laneTitle: { fontWeight: 600, fontSize: 13, flex: 1, textTransform: 'capitalize' },
  laneCount: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 18,
    height: 18,
    padding: '0 6px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    color: '#fff',
  },
  cards: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    flex: 1,
    background: 'var(--color-bg)',
    borderRadius: '0 0 var(--radius) var(--radius)',
    minHeight: 80,
  },
  card: {
    padding: '10px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 5,
    transition: 'background 0.1s',
    userSelect: 'none',
  },
  cardRow: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  cardMain: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5, flex: 1 },
  menuWrap: { position: 'relative', flexShrink: 0 },
  actionsBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    border: 0,
    borderRadius: 'var(--radius)',
    padding: '2px 6px',
    fontSize: 16,
    lineHeight: 1,
    cursor: 'pointer',
    color: 'var(--color-muted)',
  },
  menuBackdrop: { position: 'fixed', inset: 0, zIndex: 50 },
  menu: {
    position: 'absolute',
    right: 0,
    top: '100%',
    zIndex: 51,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
    minWidth: 150,
    overflow: 'hidden',
    paddingTop: 4,
    paddingBottom: 4,
  },
  menuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: '7px 12px',
    background: 'none',
    border: 0,
    textAlign: 'left',
    cursor: 'pointer',
    fontSize: 12,
  },
  cardTitle: {
    fontWeight: 500,
    fontSize: 13,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  cardSubtitle: {
    fontSize: 11,
    color: 'var(--color-muted)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  chipRow: { display: 'flex', gap: 4, flexWrap: 'wrap' },
  chip: {
    fontSize: 11,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 20,
    padding: '1px 7px',
    color: 'var(--color-muted)',
  },
  emptyLane: {
    listStyle: 'none',
    fontSize: 12,
    color: 'var(--color-muted)',
    textAlign: 'center',
    padding: '20px 12px',
  },
  emptyWrap: { display: 'flex', justifyContent: 'center', padding: '48px 0' },
  emptyText: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
};
