import Link from 'next/link';
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { LibraryClient } from './library-client';
import { fullWidthPage } from '@/components/full-width-page';

export const dynamic = 'force-dynamic';

export default async function LibraryPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('library.title')}
        </p>
        <h1 style={styles.title}>{t('library.title')}</h1>
        <p style={styles.caption}>{t('library.caption')}</p>
      </header>
      <Suspense>
        <LibraryClient />
      </Suspense>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  caption: { margin: '8px 0 0', color: 'var(--color-muted)', fontSize: 14 },
};
