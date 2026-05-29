'use client';

import type { ReactNode } from 'react';
import type { BrowserColumn, Row } from '../types';
import { cl } from '../styles';

// ─── Expanded-row detail ───────────────────────────────────────────────────────

interface ExpandedDetailProps<R extends Row> {
  row: R;
  colSpan: number;
  /** Columns used to build the default field grid when no override is supplied. */
  columns: BrowserColumn<R>[];
  renderExpandedRow?: (row: R) => ReactNode;
}

export function ExpandedDetail<R extends Row>({ row, colSpan, columns, renderExpandedRow }: ExpandedDetailProps<R>) {
  return (
    <tr className={cl.expandedRow}>
      <td colSpan={colSpan} className={cl.expandedCell}>
        {renderExpandedRow ? (
          renderExpandedRow(row)
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
              gap: '10px 20px',
            }}
          >
            {columns.map((col) => {
              const value = col.render ? col.render(row[col.key], row) : (row[col.key] ?? '—');
              return (
                <div key={col.key}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: 'var(--color-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      marginBottom: 2,
                    }}
                  >
                    {col.header}
                  </div>
                  <div style={{ fontSize: 13 }}>{value}</div>
                </div>
              );
            })}
          </div>
        )}
      </td>
    </tr>
  );
}
