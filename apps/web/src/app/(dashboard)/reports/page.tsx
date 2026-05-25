import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { env } from '@/server/env';
import { ReportsClient } from './reports-client';
import { fullWidthPage } from '@/components/full-width-page';

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ runId?: string }>;
}) {
  const t = await getTranslations('dashboardPages');
  const { runId } = await searchParams;

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('reports.title')}
        </p>
        <h1 style={styles.title}>{t('reports.title')}</h1>
        <p style={styles.caption}>{t('reports.caption')}</p>
      </header>
      <ReportsClient
        featureQueryBuilder={env.FEATURE_DYNAMIC_QUERY_BUILDER}
        initialRunId={runId}
      />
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
