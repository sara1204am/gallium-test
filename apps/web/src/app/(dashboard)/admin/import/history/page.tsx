import { getTranslations } from 'next-intl/server';
import { ImportHistoryClient } from './import-history-client';

export async function generateMetadata() {
  const t = await getTranslations('dashboardPages.adminImport');
  return { title: t('history.metaTitle') };
}

export default async function ImportHistoryPage() {
  return <ImportHistoryClient />;
}
