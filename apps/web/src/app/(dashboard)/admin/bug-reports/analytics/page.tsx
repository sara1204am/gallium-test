import { getTranslations } from 'next-intl/server';
import { BugReportAnalytics } from '../_components/BugReportAnalytics';

export async function generateMetadata() {
  const t = await getTranslations('adminBugReports');
  return { title: t('analyticsTitle') };
}

export default async function AdminBugReportsAnalyticsPage() {
  const t = await getTranslations('adminBugReports');
  return (
    <main style={{ padding: '24px 32px' }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{t('analyticsTitle')}</h1>
        <p style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 4 }}>{t('analyticsSubtitle')}</p>
      </div>
      <BugReportAnalytics />
    </main>
  );
}
