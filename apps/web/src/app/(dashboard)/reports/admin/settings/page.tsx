import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ReportSettingsCard } from './ReportSettingsCard';

export default async function ReportSettingsPage() {
  const t = await getTranslations('reports.admin.settings');
  const tHub = await getTranslations('reports.hub');
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <nav aria-label="Breadcrumb" className="mb-3 text-[13px] text-[var(--color-muted)]">
        <Link href="/" className="transition-colors hover:text-[var(--color-fg)]">
          Gallium
        </Link>
        {' / '}
        <Link href="/reports" className="transition-colors hover:text-[var(--color-fg)]">
          {tHub('title')}
        </Link>
        {' / '}
        <span className="text-[var(--color-fg)]">{t('title')}</span>
      </nav>
      <header className="mb-7">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--color-fg)]">{t('title')}</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">{t('subtitle')}</p>
      </header>
      <ReportSettingsCard />
    </div>
  );
}
