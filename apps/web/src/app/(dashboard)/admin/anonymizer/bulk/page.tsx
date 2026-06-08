import { getTranslations } from 'next-intl/server';
import { BulkClient } from './bulk-client';
import { fullWidthPage } from '@/components/full-width-page';
import '../anonymizer.css';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('anonymizer.bulk.metaTitle') };
}

export default function AnonymizerBulkPage() {
  return (
    <main style={fullWidthPage} className="az-bulk-shell">
      <BulkClient />
    </main>
  );
}
