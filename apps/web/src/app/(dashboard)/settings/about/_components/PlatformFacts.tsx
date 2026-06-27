import { getTranslations } from 'next-intl/server';

interface PlatformFactsProps {
  version: string;
  buildDate: string;
  commit: string;
  environment: string;
  languageCount: number;
}

function formatBuildDate(buildDate: string): string {
  if (!buildDate) return '—';
  const parsed = new Date(buildDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsed);
}

export async function PlatformFacts({
  version,
  buildDate,
  commit,
  environment,
  languageCount,
}: PlatformFactsProps) {
  const t = await getTranslations('dashboardPages.settings.about');

  const facts: { icon: string; label: string; value: string; mono?: boolean }[] = [
    { icon: 'pi pi-tag', label: t('versionLabel'), value: version },
    { icon: 'pi pi-calendar', label: t('facts.buildDate'), value: formatBuildDate(buildDate) },
    { icon: 'pi pi-code', label: t('facts.commit'), value: commit, mono: true },
    { icon: 'pi pi-server', label: t('environmentLabel'), value: environment },
    { icon: 'pi pi-globe', label: t('facts.languages'), value: String(languageCount) },
  ];

  return (
    <section className="rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface)] p-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {facts.map((fact) => (
          <div
            key={fact.label}
            className="flex flex-col gap-2 rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface-2)] p-3"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--g-primary-soft)] text-[var(--g-primary)]">
              <i className={fact.icon} aria-hidden="true" />
            </span>
            <span className="text-xs text-[var(--g-muted)]">{fact.label}</span>
            <span
              className={`text-sm font-semibold text-[var(--g-text)] ${
                fact.mono ? 'font-[var(--g-mono)]' : ''
              }`}
            >
              {fact.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
