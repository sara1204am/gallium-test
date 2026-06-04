import { getTranslations } from 'next-intl/server';
import { AlertListClient } from './alert-list-client';
import { AlertsPageHeader } from './alerts-page-header';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('alerts.metaTitle') };
}

export default function AdminAlertsPage() {
  return (
    <main style={fullWidthPage}>
      <AlertsPageHeader />
      <AlertListClient />
    </main>
  );
}
