import { getTranslations } from 'next-intl/server';
import { CHANGELOG_URL, releasesUrl, REPO_URL } from '../data';

interface AboutLinksProps {
  version: string;
  platformName: string;
  year: number;
}

interface AboutLink {
  href: string;
  icon: string;
  label: string;
}

/**
 * About-page footer card: external project links (changelog, releases, support)
 * rendered as outlined chips, plus a muted copyright line. RSC — resolves its
 * prose via the server `getTranslations` so it can stay async/streamable.
 */
export async function AboutLinks({ version, platformName, year }: AboutLinksProps) {
  const t = await getTranslations('dashboardPages.settings.about');

  const links: AboutLink[] = [
    { href: CHANGELOG_URL, icon: 'pi pi-history', label: t('links.changelog') },
    { href: releasesUrl(version), icon: 'pi pi-tag', label: t('links.releases') },
    { href: REPO_URL, icon: 'pi pi-question-circle', label: t('links.support') },
  ];

  return (
    <section className="rounded-[var(--g-radius-lg)] border border-[var(--g-border)] bg-[var(--g-surface)] p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--g-text)]">
        <i className="pi pi-link text-[var(--g-primary)]" aria-hidden="true" />
        <span>{t('links.title')}</span>
      </h2>

      <div className="mt-4 flex flex-wrap gap-2">
        {links.map((link) => (
          <a
            key={link.href}
            href={link.href}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-2 rounded-[var(--g-radius)] border border-[var(--g-border)] bg-[var(--g-surface-2)] px-3 py-2 text-sm text-[var(--g-text-2)] hover:text-[var(--g-primary)] hover:border-[var(--g-primary)] transition-colors no-underline"
          >
            <i className={link.icon} aria-hidden="true" />
            <span>{link.label}</span>
          </a>
        ))}
      </div>

      <p className="mt-4 text-xs text-[var(--g-muted)]">
        {t('copyright', { year, name: platformName, version })}
      </p>
    </section>
  );
}
