'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { BrowserColumn, Row, SummaryConfig } from '../types';
import { cl } from '../styles';

// ─── Sticky summary row ────────────────────────────────────────────────────────

interface SummaryRowProps<R extends Row> {
  summaryRow: SummaryConfig<R> | boolean;
  visibleCols: BrowserColumn<R>[];
  summaryCells: Map<string, ReactNode>;
  hasCheckboxCol: boolean;
  hasExpandableRows: boolean;
  hasRowActions: boolean;
}

export function SummaryRow<R extends Row>({
  summaryRow,
  visibleCols,
  summaryCells,
  hasCheckboxCol,
  hasExpandableRows,
  hasRowActions,
}: SummaryRowProps<R>) {
  const t = useTranslations('dataBrowser');
  return (
    <tr className={cl.summaryRow}>
      {hasCheckboxCol && <td className={cl.summaryCell} />}
      {hasExpandableRows && <td className={cl.summaryCell} />}
      {visibleCols.map((col, index) => (
        <td key={col.key} className={cl.summaryCell}>
          {index === 0 && !summaryCells.get(col.key) ? (
            <span style={{ color: 'var(--color-muted)' }}>
              {'Σ '}
              {(typeof summaryRow === 'object' ? summaryRow.label : undefined) ?? t('summary.label')}
            </span>
          ) : (
            summaryCells.get(col.key)
          )}
        </td>
      ))}
      {hasRowActions && <td className={cl.summaryCell} />}
    </tr>
  );
}
