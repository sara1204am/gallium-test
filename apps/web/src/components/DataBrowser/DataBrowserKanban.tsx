'use client';

import type { ReactNode } from 'react';
import { useMemo, useRef, useState } from 'react';
import type { BrowserColumn, Row } from './types';

interface Props<R extends Row> {
  rows: R[];
  columns: BrowserColumn<R>[];
  rowKey: keyof R;
  groupBy: string;
  onUpdate?: (id: string, updates: Partial<R>) => Promise<void>;
  onRowClick?: (row: R) => void;
  emptyNode?: ReactNode;
}

export function DataBrowserKanban<R extends Row>({
  rows,
  columns,
  rowKey,
  groupBy,
  onUpdate,
  onRowClick,
  emptyNode,
}: Props<R>) {
  // Track optimistic overrides so drag updates render instantly
  const [overrides, setOverrides] = useState<Map<string, Partial<R>>>(new Map());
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
      if (!seen.has(v)) { seen.add(v); vals.push(v); }
    }
    return vals.length ? vals : ['Unknown'];
  }, [displayRows, groupBy]);

  const titleCol = columns[0];
  const metaCols = columns.slice(1, 3);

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
    return <div style={s.emptyWrap}>{emptyNode ?? <p style={s.emptyText}>No results.</p>}</div>;
  }

  return (
    <div style={s.board}>
      {laneValues.map((laneVal) => {
        const laneRows = displayRows.filter((r) => String(r[groupBy] ?? 'Unknown') === laneVal);
        return (
          <div
            key={laneVal}
            style={s.lane}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => void onDrop(laneVal)}
          >
            <div style={s.laneHeader}>
              <span style={s.laneTitle}>{laneVal}</span>
              <span style={s.laneCount}>{laneRows.length}</span>
            </div>
            <div style={s.cards}>
              {laneRows.map((row) => {
                const id = String(row[rowKey]);
                return (
                  <div
                    key={id}
                    draggable={!!onUpdate}
                    onDragStart={() => onDragStart(id)}
                    style={s.card}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    <span style={s.cardTitle}>
                      {titleCol?.render
                        ? titleCol.render(row[titleCol.key], row)
                        : String(row[titleCol?.key ?? 'id'] ?? id)}
                    </span>
                    {metaCols.map((col) => (
                      <span key={col.key} style={s.cardMeta}>
                        {col.header}:{' '}
                        {col.render ? col.render(row[col.key], row) : String(row[col.key] ?? '—')}
                      </span>
                    ))}
                  </div>
                );
              })}
              {laneRows.length === 0 && (
                <div style={s.emptyLane}>Drop here</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  board: {
    display: 'flex',
    gap: 16,
    overflowX: 'auto',
    minHeight: 400,
    padding: '4px 0 16px',
    alignItems: 'flex-start',
  },
  lane: { flex: '0 0 240px', display: 'flex', flexDirection: 'column' },
  laneHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 12px',
    background: 'var(--color-surface)',
    borderRadius: 'var(--radius) var(--radius) 0 0',
    border: '1px solid var(--color-border)',
    borderBottom: 'none',
  },
  laneTitle: { fontSize: 13, fontWeight: 600, textTransform: 'capitalize' },
  laneCount: {
    fontSize: 12,
    background: 'var(--color-border)',
    borderRadius: 10,
    padding: '1px 7px',
  },
  cards: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    padding: 10,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderTop: '2px solid var(--color-primary)',
    borderRadius: '0 0 var(--radius) var(--radius)',
    minHeight: 80,
  },
  card: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '10px 12px',
    cursor: 'grab',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
    userSelect: 'none',
  },
  cardTitle: { fontSize: 13, fontWeight: 500 },
  cardMeta: { fontSize: 12, color: 'var(--color-muted)' },
  emptyLane: {
    fontSize: 12,
    color: 'var(--color-muted)',
    textAlign: 'center',
    padding: '20px 8px',
    border: '2px dashed var(--color-border)',
    borderRadius: 'var(--radius)',
  },
  emptyWrap: { display: 'flex', justifyContent: 'center', padding: '48px 0' },
  emptyText: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
};
