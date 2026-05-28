'use client';
import React from 'react';
import type { CanvasElement } from '@ga10/shared';

interface TableColumn { field: string; header: string; width?: number; format?: string; visible?: boolean; color?: string; backgroundColor?: string; }

interface TableElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

function formatValue(value: unknown, format?: string): string {
  if (value === null || value === undefined) return '';
  if (format === 'currency') return `$${Number(value).toFixed(2)}`;
  if (format === 'date') return new Date(String(value)).toLocaleDateString();
  if (format === 'number') return Number(value).toLocaleString();
  return String(value);
}

export const TableElement = React.memo(function TableElement({ element, mode, mockData = {} }: TableElementProps) {
  const props = element.props as {
    columns?: TableColumn[];
    datasourceId?: string;   // id of the Datasource config
    striped?: boolean;
    showHeader?: boolean;
    pageSize?: number;
  };

  const allColumns: TableColumn[] = props.columns ?? [];
  const columns = allColumns.filter((c) => c.visible !== false);

  const rawRows = props.datasourceId ? (mockData[props.datasourceId] as Record<string, unknown>[]) : null;
  const allRows: Record<string, unknown>[] = Array.isArray(rawRows) ? rawRows : (
    mode === 'design' && columns.length > 0
      ? [Object.fromEntries(columns.map((c) => [c.field, '—'])), Object.fromEntries(columns.map((c) => [c.field, '—']))]
      : []
  );
  const pageSize = typeof props.pageSize === 'number' && props.pageSize > 0 ? props.pageSize : undefined;
  const rows = pageSize ? allRows.slice(0, pageSize) : allRows;

  const showHeader = props.showHeader !== false; // default true
  const striped    = props.striped === true;

  const s = element.style ?? {};
  const altColor = 'var(--color-surface-secondary, #f9fafb)';

  if (columns.length === 0) {
    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed var(--color-border, #d1d5db)', borderRadius: 4, color: 'var(--color-text-secondary, #9ca3af)', fontSize: 11, fontStyle: 'italic', boxSizing: 'border-box' }}>
        Tabla sin columnas
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden', fontSize: s.fontSize ?? 11, boxSizing: 'border-box' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        {showHeader && <thead>
          <tr style={{ background: s.backgroundColor ?? 'var(--color-surface-secondary, #f3f4f6)' }}>
            {columns.map((col) => (
              <th
                key={col.field}
                style={{
                  width: col.width,
                  padding: '4px 6px',
                  textAlign: 'left',
                  fontWeight: 600,
                  borderBottom: `1px solid var(--color-border, #e5e7eb)`,
                  overflow: 'hidden',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  color: col.color ?? s.color ?? 'inherit',
                  backgroundColor: col.backgroundColor ?? undefined,
                }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>}
        <tbody>
          {rows.map((row, ri) => (
            <tr
              key={ri}
              style={{ background: striped && ri % 2 === 1 ? altColor : undefined }}
            >
              {columns.map((col) => (
                <td
                  key={col.field}
                  style={{
                    padding: '3px 6px',
                    borderBottom: '1px solid var(--color-border-tertiary, #f3f4f6)',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                    color: col.color ?? s.color ?? 'inherit',
                    backgroundColor: col.backgroundColor ?? undefined,
                  }}
                >
                  {formatValue(row[col.field], col.format)}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} style={{ padding: '8px 6px', textAlign: 'center', color: 'var(--color-text-secondary, #9ca3af)', fontStyle: 'italic' }}>
                Sin datos
              </td>
            </tr>
          )}
          {(props as { showTotals?: boolean }).showTotals && rows.length > 0 && (
            <tr style={{ fontWeight: 600, background: 'var(--color-surface-secondary)' }}>
              {columns.map((col, ci) => (
                <td key={col.field} style={{ padding: '4px 6px', borderTop: '2px solid var(--color-border)' }}>
                  {ci === 0 ? 'Total' : ''}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
      {rows.length > 3 && mode === 'design' && (
        <div style={{ padding: '2px 6px', fontSize: 10, color: 'var(--color-text-secondary)', background: 'var(--color-surface-secondary)', borderTop: '1px solid var(--color-border)' }}>
          +{rows.length - 3} filas más
        </div>
      )}
    </div>
  );
});
