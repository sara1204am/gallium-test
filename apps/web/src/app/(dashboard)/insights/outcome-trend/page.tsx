import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { OutcomeTrendClient } from './outcome-trend-client';

export const metadata = { title: 'Outcome Trend — Gallium' };

export default async function OutcomeTrendPage() {
  const t = await getTranslations('insights.outcomeTrend');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p className="ins-crumb" style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/insights">Insights</Link> / {t('title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('title')}</h1>
        </div>
        <p style={styles.desc}>{t('description')}</p>
      </header>
      <div className="ins-page-body" style={styles.body}>
        <OutcomeTrendClient />
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '24px 20px 0' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 16, flexShrink: 0 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  desc: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  // overflow:hidden — the InsightsScaffold inside owns the scroll so the report
  // controls dock and only the content below them scrolls.
  body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
};
