import { getTranslations } from 'next-intl/server';

import { TECH_STACK } from '../data';

export async function TechStack() {
  const t = await getTranslations('dashboardPages.settings.about');

  return (
    <section className="rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface)] p-5">
      <header className="mb-4 flex items-start gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--g-primary-soft)] text-[var(--g-primary)]">
          <i className="pi pi-wrench" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="m-0 text-base font-semibold text-[var(--g-text)]">{t('techStack.title')}</h2>
          <p className="mt-0.5 text-sm text-[var(--g-muted)]">{t('techStack.subtitle')}</p>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        {TECH_STACK.map((tech) => (
          <span
            key={tech.name}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--g-border)] bg-[var(--g-surface-2)] px-3 py-1.5 text-sm"
          >
            <i className={`${tech.icon} text-[var(--g-primary)]`} aria-hidden="true" />
            <span className="text-[var(--g-text)]">{tech.name}</span>
            {tech.version ? (
              <span className="font-[var(--g-mono)] text-xs text-[var(--g-muted)]">{tech.version}</span>
            ) : null}
          </span>
        ))}
      </div>
    </section>
  );
}
