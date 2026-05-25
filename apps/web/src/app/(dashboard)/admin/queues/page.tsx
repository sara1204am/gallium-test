import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { QueueBoardClient } from './queue-board-client';
import { fullWidthPage } from '@/components/full-width-page';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('queues.metaTitle') };
}

export default async function AdminQueuesPage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('queues.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('queues.title')}</h1>
        <p style={styles.sub}>{t('queues.subtitle')}</p>
      </header>
      <QueueBoardClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
};
