import { getTranslations } from 'next-intl/server';
import { APP_VERSION } from '@/lib/version.generated';
import { AboutVersionStatus } from './_components/AboutVersionStatus';

export default async function AboutPage() {
  const t = await getTranslations('dashboardPages.settings');
  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-xl rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-6 shadow-[var(--shadow-sm)]">
        <div className="flex items-start gap-3">
          <i className="pi pi-info-circle text-2xl text-[var(--color-primary)]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-[17px] font-semibold text-[var(--color-fg)]">{t('about.title')}</h1>
            <p className="mt-1 mb-4 text-sm text-[var(--color-muted)]">{t('about.subtitle')}</p>

            <dl className="m-0 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border)] pb-3">
                <dt className="text-sm text-[var(--color-muted)]">{t('about.versionLabel')}</dt>
                <dd className="m-0 text-sm font-medium text-[var(--color-fg)]">{APP_VERSION}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm text-[var(--color-muted)]">{t('about.environmentLabel')}</dt>
                <dd className="m-0 text-sm font-medium text-[var(--color-fg)]">{process.env.NODE_ENV}</dd>
              </div>
            </dl>

            <div className="mt-4">
              <AboutVersionStatus />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
