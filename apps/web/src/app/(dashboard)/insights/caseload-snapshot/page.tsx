import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { CaseloadSnapshotClient } from './caseload-snapshot-client';

export const metadata = { title: 'Caseload Snapshot — Gallium' };

export default async function CaseloadSnapshotPage() {
  const t = await getTranslations('insights.caseloadSnapshot');
  const tNav = await getTranslations('insights');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p className="ins-crumb" style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/insights">{tNav('nav')}</Link> / {t('title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('title')}</h1>
        </div>
      </header>
      <div className="ins-page-body" style={styles.body}>
        <CaseloadSnapshotClient />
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
  body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
};
