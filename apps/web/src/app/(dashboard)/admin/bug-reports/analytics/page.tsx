import { getTranslations } from 'next-intl/server';
import { fullWidthPage } from '@/components/full-width-page';
import BugReportAnalytics from '../_components/BugReportAnalytics';

export async function generateMetadata() {
  const t = await getTranslations('adminBugReports');
  return { title: t('analyticsTitle') };
}

export default async function AdminBugReportAnalyticsPage() {
  const t = await getTranslations('adminBugReports');
  return (
    <main style={fullWidthPage}>
      <h1 style={{ fontSize: 22, fontWeight: 600 }}>{t('analyticsTitle')}</h1>
      <p style={{ fontSize: 13, color: 'var(--color-muted)', marginBottom: 24 }}>
        {t('analyticsSubtitle')}
      </p>
      <BugReportAnalytics />
    </main>
  );
}
