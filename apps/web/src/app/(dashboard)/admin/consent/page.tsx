import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ConsentListClient } from '@/components/consent/ConsentListClient';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('consent');
  return { title: t('metaTitle') };
}

export default async function AdminConsentPage() {
  const t = await getTranslations('consent');
  return (
    <main style={fullWidthPage}>
      <p className="g-breadcrumb" style={{ marginBottom: 10 }}>
        <Link href="/">Gallium</Link> / {t('breadcrumb')}
      </p>
      <div className="g-page-head">
        <div>
          <h1 className="g-page-title">{t('title')}</h1>
          <p className="g-page-sub">{t('subtitle')}</p>
        </div>
        <Link href="/admin/consent/new" className="g-btn g-btn-primary">
          <i className="pi pi-plus" aria-hidden />
          {t('actions.newAgreement')}
        </Link>
      </div>
      <hr className="g-divider" />
      <ConsentListClient />
    </main>
  );
}
