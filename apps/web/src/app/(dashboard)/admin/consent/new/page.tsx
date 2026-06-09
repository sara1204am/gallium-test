import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ConsentWizard } from '@/components/consent/ConsentWizard';
import { fullWidthPage } from '@/components/full-width-page';
import type { ConsentAudience } from '@/lib/api/consent';

export async function generateMetadata() {
  const t = await getTranslations('consent');
  return { title: t('wizard.metaTitle') };
}

export default async function NewConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ audience?: string }>;
}) {
  const { audience } = await searchParams;
  const t = await getTranslations('consent');
  const initialAudience: ConsentAudience = audience === 'staff' ? 'staff' : 'subject';
  return (
    <main style={fullWidthPage}>
      <div style={{ maxWidth: 880, margin: '0 auto' }}>
        <p className="g-breadcrumb" style={{ marginBottom: 10 }}>
          <Link href="/">Gallium</Link> / <Link href="/admin/consent">{t('breadcrumb')}</Link> /{' '}
          {t('wizard.newAgreement')}
        </p>
        <div className="g-page-head">
          <div>
            <h1 className="g-page-title">{t('wizard.newAgreement')}</h1>
            <p className="g-page-sub">{t('wizard.subtitle')}</p>
          </div>
        </div>
        <hr className="g-divider" />
      </div>
      <ConsentWizard initialAudience={initialAudience} />
    </main>
  );
}
