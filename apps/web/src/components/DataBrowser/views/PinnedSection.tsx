'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { safeGet } from '@/components/databrowser-ui';
import type { BrowserColumn, Row } from '../types';

// ─── PinnedSection (FN2) ───────────────────────────────────────────────────
// Warning-tinted panel pinning rows above the main table. Mirrors the
// prototype `PinnedSection` in views.jsx: a `.g-pinned-head` ("Pinned (N)") and
// a `.g-table` mini-table with up/down reorder `.g-rowbtn`s (disabled at the
// ends) and an unpin `.g-rowbtn.pinned`. Renders nothing when empty.

interface Props {
  pinnedRows: Row[];
  columns: BrowserColumn[];
  rowKey: keyof Row;
  renderCell?: (row: Row, col: BrowserColumn) => ReactNode;
  onUnpin: (id: string) => void;
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
  onRowClick?: (row: Row) => void;
}

export function PinnedSection({
  pinnedRows,
  columns,
  rowKey,
  renderCell,
  onUnpin,
  onMoveUp,
  onMoveDown,
  onRowClick,
}: Props) {
  const t = useTranslations('dataBrowser');

  if (pinnedRows.length === 0) return null;

  return (
    <div className="g-pinned">
      <div className="g-pinned-head">
        <span className="pi pi-bookmark-fill" aria-hidden="true" />
        {t('pinned.heading', { count: pinnedRows.length })}
      </div>
      <table className="g-table">
        <tbody>
          {pinnedRows.map((row, idx) => {
            const id = String(row[rowKey]);
            return (
              <tr
                key={id}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                style={onRowClick ? { cursor: 'pointer' } : undefined}
              >
                <td style={{ inlineSize: 44 }} onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <button
                      type="button"
                      className="g-rowbtn"
                      style={{ inlineSize: 22, blockSize: 16 }}
                      title={t('pinned.moveUp')}
                      aria-label={t('pinned.moveUp')}
                      disabled={idx === 0}
                      onClick={() => onMoveUp(id)}
                    >
                      <span className="pi pi-chevron-up" style={{ fontSize: 10 }} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="g-rowbtn"
                      style={{ inlineSize: 22, blockSize: 16 }}
                      title={t('pinned.moveDown')}
                      aria-label={t('pinned.moveDown')}
                      disabled={idx === pinnedRows.length - 1}
                      onClick={() => onMoveDown(id)}
                    >
                      <span
                        className="pi pi-chevron-down"
                        style={{ fontSize: 10 }}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </td>
                {columns.map((col) => (
                  <td key={col.key}>
                    {renderCell ? renderCell(row, col) : safeGet(row, col.key)}
                  </td>
                ))}
                <td style={{ inlineSize: 64 }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="g-rowbtn pinned"
                    title={t('pinned.unpin')}
                    aria-label={t('pinned.unpin')}
                    onClick={() => onUnpin(id)}
                  >
                    <span className="pi pi-bookmark-fill" aria-hidden="true" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
