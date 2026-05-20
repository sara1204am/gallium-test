import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { env } from '@/server/env';
import { ReportGallery } from '@/components/report-designer/gallery';

export const metadata = { title: 'Report Designer — Gallium' };

/**
 * The Report Designer gallery — lists `report_definition` rows (user reports
 * and `kind:'template'` templates). Rebuilds the primitive
 * `report-builder-list-client.tsx` on the Gallium stack (PrimeReact, next-intl,
 * TanStack Query).
 */
export default async function ReportsBuilderPage() {
  const t = await getTranslations('reportDesigner.gallery');
  return (
    <main className="mx-auto max-w-[1200px] px-6 pb-16 pt-6">
      <header className="mb-6 border-b border-[var(--color-border)] pb-4">
        <p className="m-0 text-[13px] text-[var(--color-muted)]">
          <Link href="/" className="no-underline hover:underline">
            {t('breadcrumbRoot')}
          </Link>{' '}
          / {t('title')}
        </p>
        <h1 className="m-0 mt-1 text-[22px] font-semibold">{t('title')}</h1>
        <p className="m-0 mt-1 text-[14px] text-[var(--color-muted)]">
          {t('description')}
        </p>
      </header>
      <ReportGallery featureQueryBuilder={env.FEATURE_DYNAMIC_QUERY_BUILDER} />
    </main>
  );
}
