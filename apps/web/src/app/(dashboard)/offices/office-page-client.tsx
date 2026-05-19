'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { OfficeTreeClient } from './office-tree-client';
import { OfficeListClient } from './office-list-client';

type View = 'tree' | 'list';

export function OfficePageClient() {
  const [view, setView] = useState<View>('tree');
  const t = useTranslations('dashboardPages');

  const viewLabels: Record<View, string> = {
    tree: t('offices.viewTree'),
    list: t('offices.viewList'),
  };

  return (
    <div>
      <div style={styles.viewToggle}>
        {(['tree', 'list'] as View[]).map((v) => (
          <button
            key={v}
            type="button"
            style={{ ...styles.viewBtn, ...(view === v ? styles.viewBtnActive : {}) }}
            onClick={() => setView(v)}
          >
            {viewLabels[v]}
          </button>
        ))}
      </div>
      {view === 'tree' ? <OfficeTreeClient /> : <OfficeListClient />}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  viewToggle: {
    display: 'flex',
    gap: 4,
    marginBottom: 16,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 3,
    width: 'fit-content',
  },
  viewBtn: {
    background: 'transparent',
    border: 'none',
    borderRadius: 'calc(var(--radius) - 2px)',
    padding: '5px 12px',
    fontSize: 13,
    cursor: 'pointer',
    fontWeight: 500,
    color: 'var(--color-muted)',
  },
  viewBtnActive: {
    background: 'var(--color-surface)',
    color: 'var(--color-fg)',
    boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
  },
};
