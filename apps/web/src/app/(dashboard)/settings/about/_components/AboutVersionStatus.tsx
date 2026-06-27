'use client';

import { useTranslations } from 'next-intl';
import { useVersionStatus } from '@/hooks/useVersionStatus';

/**
 * Small status pill for the About page: a muted green "up to date" badge when
 * this bundle matches the server, or an amber "update available" badge with a
 * reload button when a newer version has been deployed. Polling is disabled — a
 * single on-mount/focus check is enough for a settings page. Skinned with the
 * `--g-*` token system to match the redesigned About page.
 */
export function AboutVersionStatus() {
  const t = useTranslations('dashboardPages.settings');
  const { updateAvailable } = useVersionStatus({ poll: false });

  if (updateAvailable) {
    return (
      <div
        className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium bg-[var(--g-type-warning-bg)] text-[var(--g-type-warning)]"
        style={{
          borderColor: 'color-mix(in srgb, var(--g-type-warning) 40%, var(--g-surface))',
        }}
      >
        <i className="pi pi-exclamation-triangle text-xs" aria-hidden="true" />
        <span>{t('about.updateAvailable')}</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="ml-1 cursor-pointer rounded-full bg-transparent px-2 py-0.5 text-xs font-semibold underline underline-offset-2 hover:no-underline text-[var(--g-type-warning)]"
        >
          {t('about.reload')}
        </button>
      </div>
    );
  }

  return (
    <div
      className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium bg-[var(--g-success-bg)] text-[var(--g-success)]"
      style={{
        borderColor: 'color-mix(in srgb, var(--g-success) 40%, var(--g-surface))',
      }}
    >
      <i className="pi pi-check-circle text-xs" aria-hidden="true" />
      <span>{t('about.upToDate')}</span>
    </div>
  );
}
