'use client';

import { useTranslations } from 'next-intl';

export interface RowDiffCellProps {
  from: unknown;
  to: unknown;
}

export function RowDiffCell({ from, to }: RowDiffCellProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const fromStr = from === null || from === undefined ? '' : String(from);
  const toStr = to === null || to === undefined ? '' : String(to);
  const changed = fromStr !== toStr;

  return (
    <div className="flex flex-col gap-1" style={{ fontFamily: 'monospace', fontSize: 12 }}>
      {changed && fromStr && (
        <span title={t('diff.from')} style={fromStyle}>
          − {fromStr}
        </span>
      )}
      <span title={changed ? t('diff.to') : t('diff.unchanged')} style={changed ? toStyle : unchangedStyle}>
        {changed ? '+ ' : ''}
        {toStr || '—'}
      </span>
    </div>
  );
}

const fromStyle: React.CSSProperties = {
  color: '#991b1b',
  background: '#fee2e2',
  padding: '1px 6px',
  borderRadius: 3,
  textDecoration: 'line-through',
};

const toStyle: React.CSSProperties = {
  color: '#065f46',
  background: '#d1fae5',
  padding: '1px 6px',
  borderRadius: 3,
};

const unchangedStyle: React.CSSProperties = {
  color: 'var(--color-muted)',
  padding: '1px 6px',
};
