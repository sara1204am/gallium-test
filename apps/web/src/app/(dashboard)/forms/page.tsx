import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { FormsListClient } from './forms-list-client';
import { fullWidthPage } from '@/components/full-width-page';
import './forms-runtime.css';

export async function generateMetadata() {
  const t = await getTranslations('dashboardPages');
  return { title: t('forms.title') };
}

export default async function FormsPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main className="forms-rt" style={fullWidthPage}>
      <header className="forms-rt-header">
        <p className="forms-rt-crumb">
          <Link href="/">Gallium</Link> / {t('forms.title')}
        </p>
        <h1 className="forms-rt-title">{t('forms.title')}</h1>
        <p className="forms-rt-subtitle">{t('forms.subtitle')}</p>
      </header>
      <FormsListClient />
    </main>
  );
}
