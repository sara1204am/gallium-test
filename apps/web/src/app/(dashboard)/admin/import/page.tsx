import { getTranslations } from 'next-intl/server';
import { ImportClient } from './import-client';

export async function generateMetadata() {
  const t = await getTranslations('dashboardPages.adminImport');
  return { title: t('metaTitle') };
}

export default async function AdminImportPage() {
  return <ImportClient />;
}
