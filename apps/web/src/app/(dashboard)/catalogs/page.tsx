'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CatalogListClient } from './catalog-list-client';
import { CatalogImportDialog } from '@/components/catalog/CatalogImportDialog';
import { CatalogExportDialog } from '@/components/catalog/CatalogExportDialog';
import { fullWidthPage } from '@/components/full-width-page';

export default function CatalogsPage() {
  const t = useTranslations('dashboardPages');
  const [showImport, setShowImport] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('catalogs.title')}
        </p>
        <div style={styles.titleRow}>
          <div>
            <h1 style={styles.title}>{t('catalogs.title')}</h1>
            <p style={styles.sub}>{t('catalogs.subtitle')}</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setShowExport(true)} style={styles.actionBtn}>
              {t('catalogs.exportBtn')}
            </button>
            <Link href="/catalogs/new" style={styles.addBtn}>
              {t('catalogs.addBtn')}
            </Link>
          </div>
        </div>
      </header>
      <CatalogListClient key={refreshKey} onImport={(catalogId) => setShowImport(catalogId)} />

      {showImport && (
        <CatalogImportDialog
          catalogId={showImport}
          catalogCode=""
          onClose={() => { setShowImport(null); setRefreshKey((k) => k + 1); }}
          onImported={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {showExport && (
        <CatalogExportDialog onClose={() => setShowExport(false)} />
      )}
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  addBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
    flexShrink: 0,
    marginTop: 4,
  },
};
