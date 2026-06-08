import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { OfficePageClient } from './office-page-client';

export const metadata = { title: 'Offices — Gallium' };

export default async function OfficesPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('offices.title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('offices.title')}</h1>
          <div style={styles.headerActions}>
            <Link href="/admin/offices/trash" style={styles.trashBtn}>
              <i className="pi pi-trash" style={{ marginRight: 6, fontSize: 13 }} />
              {t('offices.trash.title')}
            </Link>
            <Link href="/admin/offices/new" style={styles.addBtn}>
              {t('offices.addBtn')}
            </Link>
          </div>
        </div>
      </header>
      <OfficePageClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  // Full-height flex column so the tree/map view fills the dashboard content
  // area and only the tree body (or map) scrolls — header stays sticky.
  page: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    padding: '20px 20px 0',
    overflow: 'hidden',
  },
  header: { paddingBottom: 12, borderBottom: '1px solid var(--color-border)', marginBottom: 12, flexShrink: 0 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  trashBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    background: 'transparent',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
  },
  addBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
  },
};
