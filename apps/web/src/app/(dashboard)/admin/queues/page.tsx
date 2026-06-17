import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { QueueBoardClient } from './queue-board-client';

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
  // Bounded-height flex column so the board fills the AppShell <main> (a flex-1
  // child of a 100vh column → height:100% is definite) and the table body scrolls
  // internally with a sticky header, instead of the whole page scrolling. NOT the
  // shared `fullWidthPage` (which has no height) — see queues AGENTS.md "Layout".
  page: {
    padding: '24px 20px 0',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
  },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24, flexShrink: 0 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
};
