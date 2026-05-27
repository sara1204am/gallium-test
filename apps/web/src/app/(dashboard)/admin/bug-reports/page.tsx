import { getTranslations } from 'next-intl/server';
import { BugReportsList } from './_components/BugReportsList';

export async function generateMetadata() {
  const t = await getTranslations('adminBugReports');
  return { title: t('title') };
}

export default async function AdminBugReportsPage() {
  const t = await getTranslations('adminBugReports');
  return (
    <main style={{ padding: '24px 32px' }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{t('title')}</h1>
        <p style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 4 }}>{t('subtitle')}</p>
      </div>
      <BugReportsList />
    </main>
  );
}
