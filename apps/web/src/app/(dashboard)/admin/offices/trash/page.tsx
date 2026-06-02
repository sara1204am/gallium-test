import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { OfficeTrashClient } from './trash-client';
import { fullWidthPage } from '@/components/full-width-page';

export const metadata = { title: 'Trash — Offices — Gallium' };

export default async function OfficeTrashPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> /{' '}
          <Link href="/admin/offices">{t('offices.title')}</Link> /{' '}
          {t('offices.trash.title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('offices.trash.title')}</h1>
          <Link href="/admin/offices" style={styles.backBtn}>
            <i className="pi pi-arrow-left" style={{ marginRight: 6, fontSize: 12 }} />
            {t('offices.trash.back')}
          </Link>
        </div>
      </header>
      <OfficeTrashClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  backBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    background: 'transparent',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '7px 14px',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
  },
};
