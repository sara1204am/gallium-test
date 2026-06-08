import { getTranslations } from 'next-intl/server';
import { AnonymizerClient } from './anonymizer-client';
import { fullWidthPage } from '@/components/full-width-page';
import './anonymizer.css';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('anonymizer.metaTitle') };
}

export default function AdminAnonymizerPage() {
  return (
    <main style={fullWidthPage}>
      <AnonymizerClient />
    </main>
  );
}
