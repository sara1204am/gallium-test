// GA10 Task 3 — admin bug-reports review page (Server Component).
//
// The page itself is admin-gated via `withAuth({ roles: ['admin'] })` on the
// downstream API routes (the client widget here invokes them). Layout-level
// auth middleware already redirects unauthenticated users to /login.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { BugReportsClient } from './_components/BugReportsClient';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('adminBugReports');
  return { title: t('title') };
}

export default async function AdminBugReportsPage() {
  const t = await getTranslations('adminBugReports');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('title')}
        </p>
        <h1 style={styles.title}>{t('title')}</h1>
        <p style={styles.sub}>{t('subtitle')}</p>
      </header>
      <BugReportsClient />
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
