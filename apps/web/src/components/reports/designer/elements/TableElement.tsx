'use client';
import React from 'react';
import { useTranslations, useMessages } from 'next-intl';
import { translateLabel, cellValueFor, resolveCellDecoration, computeColumnDomain, type CanvasElement, type ColorRule, type ConditionalFormat, type ColumnDomain } from '@ga10/shared';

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

  // Sum a numeric/currency column across the given rows (real total, not a stub).
  function columnTotal(col: TableColumn, list: Record<string, unknown>[]): string | null {
    if (col.format !== 'number' && col.format !== 'currency') return null;
    const sum = list.reduce((acc, r) => acc + (Number(r[col.field]) || 0), 0);
    return formatValue(sum, col.format);
  }

  // Group rows by the groupBy field (preserving first-seen order).
  const groups: Array<{ key: string | null; rows: Record<string, unknown>[] }> = groupBy
    ? (() => {
        const map = new Map<string, Record<string, unknown>[]>();
        for (const r of rows) {
          const k = String(r[groupBy] ?? '');
          (map.get(k) ?? map.set(k, []).get(k)!).push(r);
        }
        return [...map.entries()].map(([key, rs]) => ({ key, rows: rs }));
      })()
    : [{ key: null, rows }];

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
          {groups.map((g) => (
            <React.Fragment key={g.key ?? '__all__'}>
              {g.key !== null && (
                <tr style={{ background: 'var(--color-surface-secondary, #eef2ff)', fontWeight: 600 }}>
                  <td colSpan={columns.length} style={{ padding: '3px 6px', borderBottom: '1px solid var(--color-border)' }}>
                    {g.key || '—'}
                  </td>
                </tr>
              )}
              {g.rows.map((row) => dataRow(row))}
            </React.Fragment>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} style={{ padding: '8px 6px', textAlign: 'center', color: 'var(--color-text-secondary, #9ca3af)', fontStyle: 'italic' }}>
                {t('tableNoData')}
              </td>
            </tr>
          )}
          {showTotals && rows.length > 0 && (
            <tr style={{ fontWeight: 600, background: 'var(--color-surface-secondary)' }}>
              {columns.map((col, ci) => {
                const total = columnTotal(col, rows);
                return (
                  <td key={col.field} style={{ padding: '4px 6px', borderTop: '2px solid var(--color-border)' }}>
                    {ci === 0 && total === null ? t('tableTotal') : (total ?? '')}
                  </td>
                );
              })}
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
