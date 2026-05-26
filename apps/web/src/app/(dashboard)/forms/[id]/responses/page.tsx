import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ResponsesClient } from './responses-client';
import { fullWidthPage } from '@/components/full-width-page';
import '../../forms-runtime.css';

export async function generateMetadata() {
  const t = await getTranslations('dashboardPages');
  return { title: t('forms.responses.title') };
}

export default async function FormResponsesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations('dashboardPages');
  return (
    <main className="forms-rt" style={fullWidthPage}>
      <header className="forms-rt-header">
        <p className="forms-rt-crumb">
          <Link href="/">Gallium</Link> /{' '}
          <Link href="/forms">{t('forms.title')}</Link> /{' '}
          {t('forms.responses.title')}
        </p>
        <h1 className="forms-rt-title">{t('forms.responses.title')}</h1>
        <p className="forms-rt-subtitle">{t('forms.responses.subtitle')}</p>
      </header>
      <ResponsesClient id={id} />
    </main>
  );
}
