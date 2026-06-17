import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { LogsClient } from './logs-client';

export async function generateMetadata() {
  const t = await getTranslations('adminLogs');
  return { title: t('title') };
}

export default async function AdminLogsPage() {
  const t = await getTranslations('adminLogs');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('title')}
        </p>
        <h1 style={styles.title}>{t('title')}</h1>
        <p style={styles.sub}>{t('subtitle')}</p>
      </header>
      <LogsClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  // Bounded-height flex column so the DataBrowser scrolls its table body
  // internally (sticky header) while the page chrome stays fixed. The AppShell
  // <main> is a flex-1 child of a 100vh column, so height:100% is definite.
  // (Cannot use the shared `fullWidthPage` — it has no height, collapsing the
  // table's `flex:1` body to 0.)
  page: { height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0, padding: '24px 20px 16px', overflow: 'hidden' },
  header: { flexShrink: 0, paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
};
