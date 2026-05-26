import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { FormFillClient } from './form-fill-client';
import { fullWidthPage } from '@/components/full-width-page';
import '../forms-runtime.css';

export async function generateMetadata() {
  const t = await getTranslations('dashboardPages');
  return { title: t('forms.fill.title') };
}

export default async function FormFillPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations('dashboardPages');
  return (
    <main className="forms-rt forms-rt-panel" style={fullWidthPage}>
      <header className="forms-rt-header">
        <p className="forms-rt-crumb">
          <Link href="/">Gallium</Link> /{' '}
          <Link href="/forms">{t('forms.title')}</Link>
        </p>
      </header>
      <FormFillClient id={id} />
    </main>
  );
}
