import { getTranslations } from 'next-intl/server';

import { CAPABILITIES } from '../data';

export async function Capabilities() {
  const t = await getTranslations('dashboardPages.settings.about');

  return (
    <section className="rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface)] p-5">
      <header className="mb-4 flex items-start gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--g-primary-soft)] text-[var(--g-primary)]">
          <i className="pi pi-th-large" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="m-0 text-base font-semibold text-[var(--g-text)]">{t('capabilities.title')}</h2>
          <p className="mt-0.5 text-sm text-[var(--g-muted)]">{t('capabilities.subtitle')}</p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CAPABILITIES.map((capability) => (
          <div
            key={capability.key}
            className="rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface)] p-4 transition-shadow hover:shadow-[var(--g-shadow-sm)]"
          >
            <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--g-primary-soft)] text-[var(--g-primary)]">
              <i className={capability.icon} aria-hidden="true" />
            </span>
            <p className="m-0 text-sm font-semibold text-[var(--g-text)]">
              {t(`capabilities.${capability.key}.title`)}
            </p>
            <p className="mt-1 text-sm text-[var(--g-muted)]">
              {t(`capabilities.${capability.key}.desc`)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
