import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { DmsListClient } from './dms-list-client';
import { fullWidthPage } from '@/components/full-width-page';

export default async function DmsListPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('dms.title')}
        </p>
        <h1 style={styles.title}>{t('dms.title')}</h1>
      </header>
      <DmsListClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
