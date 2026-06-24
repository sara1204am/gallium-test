'use client';
// [WIZ-EPIC]
import React from 'react';
import { useTranslations } from 'next-intl';
import type { WizardColumn } from '../wizard.types';
import { evaluateCalc } from './calc-eval';

// Resolve a cell's raw value: calculated columns are evaluated per row from
// their expression (the raw rows only carry the base datasource fields), so the
// preview shows the same values the report engine produces. Plain columns read
// the field directly.
function cellValue(row: Record<string, unknown>, col: WizardColumn): unknown {
  if (col.isCalculated && col.expression) {
    const r = evaluateCalc(col.expression, row);
    return r.ok ? r.value : null;
  }
  return row[col.key];
}

export interface DataPreviewProps {
  columns: WizardColumn[];
  rows: Record<string, unknown>[];
  loading?: boolean;
  maxRows?: number;
  totalRows?: number;
}

function formatCell(val: unknown, type: WizardColumn['type'], currencyCode?: string): string {
  if (val === null || val === undefined) return '—';
  if (type === 'currency') {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: currencyCode ?? 'USD' }).format(Number(val));
  }
  if (type === 'date') {
    try { return new Date(String(val)).toLocaleDateString(); } catch { return String(val); }
  }
  if (type === 'number') return Number(val).toLocaleString();
  if (type === 'boolean') return val ? '✓' : '✗';
  return String(val);
}

export function DataPreview({ columns, rows, loading = false, maxRows = 10, totalRows }: DataPreviewProps) {
  const t = useTranslations('reports.wizard.dataPreview');
  const visibleCols = columns.filter((c) => c.visible);
  const displayRows = rows.slice(0, maxRows);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 0', gap: 8, color: 'var(--color-muted, #6b7280)' }}>
        <i className="pi pi-spin pi-spinner" style={{ fontSize: 18 }} />
        <span style={{ fontSize: 13 }}>{t('loading')}</span>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--color-faint, #9ca3af)', fontSize: 13, fontStyle: 'italic', border: '1px dashed var(--color-border, #e5e7eb)', borderRadius: 8 }}>
        {t('noData')}
      </div>
    );
  }

  const total = totalRows ?? rows.length;

  return (
    <div>
      {/* Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontSize: 12, color: 'var(--color-muted, #6b7280)' }}>
          {t.rich('showing', { shown: displayRows.length, total, b: (c) => <strong>{c}</strong> })}
        </span>
        {visibleCols.length !== columns.length && (
          <span style={{ fontSize: 11, color: 'var(--color-faint, #9ca3af)' }}>
            {t('hiddenColumns', { count: columns.length - visibleCols.length })}
          </span>
        )}
      </div>

      {/* Table */}
      <div style={{ overflowX: 'auto', border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--color-surface-2, #f9fafb)' }}>
              {visibleCols.map((col) => (
                <th
                  key={col.key}
                  style={{
                    padding: '7px 10px',
                    textAlign: 'left',
                    fontWeight: 600,
                    color: 'var(--color-fg, #111827)',
                    borderBottom: '1px solid var(--color-border, #e5e7eb)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {col.label}
                  {col.isCalculated && (
                    <span style={{ marginLeft: 4, fontSize: 10, background: 'color-mix(in srgb, var(--color-primary) 14%, var(--color-surface, #fff))', color: 'var(--color-primary, #2563eb)', borderRadius: 3, padding: '1px 4px' }}>∑</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row, ri) => (
              <tr
                key={ri}
                style={{ background: ri % 2 === 1 ? 'var(--color-surface-2, #f9fafb)' : 'var(--color-surface, #fff)' }}
              >
                {visibleCols.map((col) => (
                  <td
                    key={col.key}
                    style={{
                      padding: '5px 10px',
                      borderBottom: '1px solid var(--color-surface-raised, #f3f4f6)',
                      color: 'var(--color-fg, #111827)',
                      maxWidth: 200,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      fontFamily: col.type === 'number' || col.type === 'currency' ? 'monospace' : undefined,
                      textAlign: col.type === 'number' || col.type === 'currency' ? 'right' : 'left',
                    }}
                  >
                    {formatCell(cellValue(row, col), col.type, col.currencyCode)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
