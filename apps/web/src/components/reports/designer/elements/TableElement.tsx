'use client';
import React from 'react';
import { useTranslations, useMessages } from 'next-intl';
import { translateLabel, cellValueFor, resolveCellDecoration, computeColumnDomain, buildTableRowModel, type CanvasElement, type ColorRule, type ConditionalFormat, type ColumnDomain, type TableModelRow } from '@ga10/shared';

interface TableColumn { field: string; header: string; width?: number; format?: string; visible?: boolean; color?: string; backgroundColor?: string; expression?: string; colorRules?: ColorRule[]; backgroundRules?: ColorRule[]; conditionalFormat?: ConditionalFormat; }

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
  const t = useTranslations('reports.designer.elements');
  const messages = useMessages() as Record<string, unknown>;
  // In preview, resolve a header authored as an i18n key (no-op for normal text);
  // design mode shows the raw authored header so it stays editable in Properties.
  const headerText = (h: string): string => (mode === 'preview' ? translateLabel(h, messages) : h);
  const props = element.props as {
    columns?: TableColumn[];
    datasourceId?: string;   // id of the Datasource config
    striped?: boolean;
    showHeader?: boolean;
    showTotals?: boolean;
    subtotals?: boolean;
    groupBy?: string;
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
  const showTotals = props.showTotals === true;
  const groupBy    = props.groupBy && columns.some((c) => c.field === props.groupBy) ? props.groupBy : undefined;

  const s = element.style ?? {};
  const altColor = 'var(--color-surface-secondary, #f9fafb)';

  // Shared row model (#8): group headers + data + per-group subtotals + grand total.
  // Numeric/currency columns are summed (parity with the previous totals row).
  const exprByField: Record<string, string | undefined> = {};
  columns.forEach((c) => { exprByField[c.field] = c.expression; });
  const aggregations = columns
    .filter((c) => c.format === 'number' || c.format === 'currency')
    .map((c) => ({ field: c.field, fn: 'sum' as const }));
  const model = buildTableRowModel(rows, {
    groupBy,
    aggregations,
    subtotals: props.subtotals === true && !!groupBy,
    grandTotal: showTotals,
    valueGetter: (r, f) => cellValueFor(r, f, exprByField[f]),
  });

  // Numeric domains for data-bar / color-scale columns (over all mock rows).
  const domains: Record<string, ColumnDomain | null> = {};
  for (const col of columns) {
    if (col.conditionalFormat) domains[col.field] = computeColumnDomain(allRows, col.field);
  }

  let rowIndex = 0;
  function dataRow(row: Record<string, unknown>) {
    const ri = rowIndex++;
    return (
      <tr key={`r${ri}`} style={{ background: striped && ri % 2 === 1 ? altColor : undefined }}>
        {columns.map((col) => {
          const cellVal = cellValueFor(row, col.field, col.expression);
          // Visual conditional formatting (same shared resolver as the engines).
          const dec = resolveCellDecoration(col, cellVal, row, domains[col.field]);
          return (
          <td
            key={col.field}
            style={{
              position: 'relative',
              padding: '3px 6px',
              borderBottom: '1px solid var(--color-border-tertiary, #f3f4f6)',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
              color: dec.textColor ?? s.color ?? 'inherit',
              backgroundColor: dec.dataBar ? undefined : dec.background,
            }}
          >
            {dec.dataBar && (
              <span
                aria-hidden
                style={{
                  position: 'absolute', left: 0, top: 0, bottom: 0,
                  width: `${dec.dataBar.widthPct}%`, background: dec.dataBar.color, opacity: 0.3, zIndex: 0,
                }}
              />
            )}
            <span style={{ position: 'relative', zIndex: 1 }}>{formatValue(cellVal, col.format)}</span>
          </td>
          );
        })}
      </tr>
    );
  }

  // Subtotal / grand-total row: aggregated value per column, else a label in col 0.
  function aggRow(mr: TableModelRow, kind: 'subtotal' | 'grand-total', key: string) {
    const label = kind === 'subtotal' ? t('tableSubtotal') : t('tableTotal');
    const borderTop = kind === 'grand-total' ? '2px solid var(--color-border)' : '1px solid var(--color-border)';
    return (
      <tr key={key} style={{ fontWeight: 600, background: 'var(--color-surface-secondary)' }}>
        {columns.map((col, ci) => {
          const aggVal = mr.row[col.field];
          const text = aggVal != null ? formatValue(aggVal, col.format) : ci === 0 ? label : '';
          return (
            <td key={col.field} style={{ padding: '4px 6px', borderTop }}>
              {text}
            </td>
          );
        })}
      </tr>
    );
  }

  if (columns.length === 0) {
    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed var(--color-border, #d1d5db)', borderRadius: 4, color: 'var(--color-text-secondary, #9ca3af)', fontSize: 11, fontStyle: 'italic', boxSizing: 'border-box' }}>
        {t('tableNoColumns')}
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
                {headerText(col.header)}
              </th>
            ))}
          </tr>
        </thead>}
        <tbody>
          {model.map((mr, i) => {
            if (mr.kind === 'group-header') {
              return (
                <tr key={`gh${i}`} style={{ background: 'var(--color-surface-secondary, #eef2ff)', fontWeight: 600 }}>
                  <td colSpan={columns.length} style={{ padding: '3px 6px', borderBottom: '1px solid var(--color-border)' }}>
                    {String(mr.groupValue ?? '') || '—'}
                  </td>
                </tr>
              );
            }
            if (mr.kind === 'subtotal') return aggRow(mr, 'subtotal', `st${i}`);
            if (mr.kind === 'grand-total') return aggRow(mr, 'grand-total', `gt${i}`);
            return dataRow(mr.row);
          })}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} style={{ padding: '8px 6px', textAlign: 'center', color: 'var(--color-text-secondary, #9ca3af)', fontStyle: 'italic' }}>
                {t('tableNoData')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {rows.length > 3 && mode === 'design' && (
        <div style={{ padding: '2px 6px', fontSize: 10, color: 'var(--color-text-secondary)', background: 'var(--color-surface-secondary)', borderTop: '1px solid var(--color-border)' }}>
          {t('tableMoreRows', { count: rows.length - 3 })}
        </div>
      )}
    </div>
  );
});
