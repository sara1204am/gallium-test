import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { OfficePageClient } from './office-page-client';
import { fullWidthPage } from '@/components/full-width-page';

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
          <Link href="/admin/offices/new" style={styles.addBtn}>
            {t('offices.addBtn')}
          </Link>
        </div>
      </header>
      <OfficePageClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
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
