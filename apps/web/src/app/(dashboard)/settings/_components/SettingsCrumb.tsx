import Link from 'next/link';

interface SettingsCrumbProps {
  /** Localized label of the current section (e.g. "Profile"). */
  current: string;
  /** Localized label of the settings root (e.g. "Settings"). */
  rootLabel: string;
}

/**
 * Shared breadcrumb for every settings sub-page: `Settings / <current>`.
 * The root links back to the profile landing page.
 */
export function SettingsCrumb({ current, rootLabel }: SettingsCrumbProps) {
  return (
    <nav aria-label={rootLabel} className="text-[13px] text-[var(--color-muted)]">
      <Link href="/settings/profile" className="hover:text-[var(--color-fg)] no-underline">
        {rootLabel}
      </Link>
      <span className="mx-1.5" aria-hidden="true">
        /
      </span>
      <span className="text-[var(--color-fg)]">{current}</span>
    </nav>
  );
}
