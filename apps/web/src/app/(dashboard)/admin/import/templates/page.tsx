import { getTranslations } from 'next-intl/server';
import { ImportTemplatesClient } from './import-templates-client';

export async function generateMetadata() {
  const t = await getTranslations('dashboardPages.adminImport');
  return { title: t('templates.metaTitle') };
}

export default async function ImportTemplatesPage() {
  return <ImportTemplatesClient />;
}
