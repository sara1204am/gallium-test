import { getTranslations } from 'next-intl/server';
import { AboutVersionStatus } from './AboutVersionStatus';

interface AboutHeroProps {
  platformName: string;
  logoUrl: string | null;
  version: string;
  environment: string;
}

// Identity band for the About page: a soft gradient card showing the platform
// logo/monogram, name, tagline, and a row of metadata chips (version,
// environment) plus the live client version-status island.
export async function AboutHero({ platformName, logoUrl, version, environment }: AboutHeroProps) {
  const t = await getTranslations('dashboardPages.settings.about');

  return (
    <div
      className="rounded-[var(--g-radius-xl)] p-6 shadow-[var(--g-shadow-md)] sm:p-8"
      style={{
        background: 'linear-gradient(135deg, var(--g-primary-soft), var(--g-surface))',
      }}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {logoUrl ? (
          // biome-ignore lint/performance/noImgElement: branding logo is an arbitrary remote/object URL, not an optimizable build asset.
          <img src={logoUrl} alt={platformName} style={{ height: 48, width: 'auto' }} />
        ) : (
          <div
            className="flex shrink-0 items-center justify-center rounded-full text-xl font-bold"
            style={{
              width: 48,
              height: 48,
              background: 'var(--g-primary)',
              color: 'var(--g-on-primary)',
            }}
          >
            {platformName.charAt(0).toUpperCase()}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h1 className="m-0 text-2xl font-bold text-[var(--g-text)]">{platformName}</h1>
          <p className="mt-1 mb-0 text-sm text-[var(--g-muted)]">{t('tagline')}</p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--g-border)] bg-[var(--g-surface-2)] px-3 py-1 text-xs font-medium text-[var(--g-text-2)]">
          <i className="pi pi-tag" style={{ fontSize: 11 }} aria-hidden="true" />
          {t('versionChip', { version })}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--g-border)] bg-[var(--g-surface-2)] px-3 py-1 text-xs font-medium text-[var(--g-text-2)]">
          <i className="pi pi-server" style={{ fontSize: 11 }} aria-hidden="true" />
          {t('environmentLabel')} {environment}
        </span>
        <AboutVersionStatus />
      </div>
    </div>
  );
}
