import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

// The appearance settings moved into the topbar theme picker. This route is
// kept only so existing bookmarks render a friendly notice instead of a 404.
export default async function AppearanceMovedPage() {
  const t = await getTranslations('dashboardPages.settings.appearance');
  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-xl rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-6 shadow-[var(--shadow-sm)]">
        <div className="flex items-start gap-3">
          <i className="pi pi-palette text-2xl text-[var(--color-primary)]" aria-hidden="true" />
          <div>
            <h1 className="m-0 text-[17px] font-semibold text-[var(--color-fg)]">{t('movedTitle')}</h1>
            <p className="mt-1 mb-4 text-sm text-[var(--color-muted)]">{t('movedDesc')}</p>
            <Link
              href="/settings/profile"
              className="inline-flex items-center gap-2 rounded-[var(--radius)] bg-[var(--color-primary)] px-3.5 py-2 text-sm font-medium text-[var(--color-primary-fg)] no-underline"
            >
              <i className="pi pi-arrow-left" aria-hidden="true" />
              {t('movedBack')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
