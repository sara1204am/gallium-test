'use client';
import React from 'react';
import { useTranslations } from 'next-intl';
import { buildPivotModel, type CanvasElement, type AggFn } from '@ga10/shared';

interface PivotElementProps {
  element: CanvasElement;
  mode: 'design' | 'preview';
  mockData?: Record<string, unknown>;
}

function fmtNum(v: number | null): string {
  return v == null ? '' : Number(v).toLocaleString();
}

// Cross-tab matrix (#11): rowField down the side, colField across the top, an
// aggregated valueField in each cell. Same shared buildPivotModel the engines use.
export const PivotElement = React.memo(function PivotElement({ element, mode, mockData = {} }: PivotElementProps) {
  const t = useTranslations('reports.designer.elements');
  const props = element.props as {
    datasourceId?: string;
    rowField?: string;
    colField?: string;
    valueField?: string;
    agg?: AggFn;
    rowTotals?: boolean;
    colTotals?: boolean;
  };
  const s = element.style ?? {};
  const configured = Boolean(props.rowField && props.colField && props.valueField);

  if (!configured) {
    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed var(--color-border, #d1d5db)', borderRadius: 4, color: 'var(--color-text-secondary, #9ca3af)', fontSize: 11, fontStyle: 'italic', boxSizing: 'border-box', padding: 6, textAlign: 'center' }}>
        {t('pivotConfigure')}
      </div>
    );
  }

  const rawRows = props.datasourceId ? (mockData[props.datasourceId] as Record<string, unknown>[]) : null;
  const rows: Record<string, unknown>[] = Array.isArray(rawRows) ? rawRows : [];

  const showRowTotals = props.rowTotals !== false;
  const showColTotals = props.colTotals !== false;
  const model = buildPivotModel(rows, {
    rowField: props.rowField!,
    colField: props.colField!,
    valueField: props.valueField!,
    agg: props.agg ?? 'sum',
    rowTotals: showRowTotals,
    colTotals: showColTotals,
  });

  const headerBg = s.backgroundColor ?? 'var(--color-surface-secondary, #f3f4f6)';
  const cellStyle: React.CSSProperties = { padding: '3px 6px', borderBottom: '1px solid var(--color-border-tertiary, #f3f4f6)', borderRight: '1px solid var(--color-border-tertiary, #f3f4f6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'right', color: s.color ?? 'inherit' };
  const headStyle: React.CSSProperties = { ...cellStyle, fontWeight: 600, textAlign: 'left', background: headerBg };
  const totalBorder = '2px solid var(--color-border)';
  const colSpan = model.colKeys.length + 1 + (showRowTotals ? 1 : 0);

  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden', fontSize: s.fontSize ?? 11, boxSizing: 'border-box' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <thead>
          <tr>
            <th style={headStyle}>{props.rowField}</th>
            {model.colKeys.map((ck) => (
              <th key={ck} style={{ ...headStyle, textAlign: 'right' }}>{ck || '—'}</th>
            ))}
            {showRowTotals && <th style={{ ...headStyle, textAlign: 'right' }}>{t('tableTotal')}</th>}
          </tr>
        </thead>
        <tbody>
          {model.rowKeys.map((rk, ri) => (
            <tr key={rk}>
              <td style={{ ...cellStyle, textAlign: 'left', fontWeight: 600, background: headerBg }}>{rk || '—'}</td>
              {model.cells[ri]!.map((v, ci) => <td key={ci} style={cellStyle}>{fmtNum(v)}</td>)}
              {showRowTotals && model.rowTotals && <td style={{ ...cellStyle, fontWeight: 600 }}>{fmtNum(model.rowTotals[ri]!)}</td>}
            </tr>
          ))}
          {model.rowKeys.length === 0 && (
            <tr>
              <td colSpan={colSpan} style={{ padding: '8px 6px', textAlign: 'center', color: 'var(--color-text-secondary, #9ca3af)', fontStyle: 'italic' }}>
                {t('tableNoData')}
              </td>
            </tr>
          )}
          {showColTotals && model.colTotals && model.rowKeys.length > 0 && (
            <tr style={{ fontWeight: 600, background: headerBg }}>
              <td style={{ ...cellStyle, textAlign: 'left', borderTop: totalBorder }}>{t('tableTotal')}</td>
              {model.colTotals.map((v, ci) => <td key={ci} style={{ ...cellStyle, borderTop: totalBorder }}>{fmtNum(v)}</td>)}
              {showRowTotals && <td style={{ ...cellStyle, borderTop: totalBorder }}>{fmtNum(model.grandTotal)}</td>}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
});
