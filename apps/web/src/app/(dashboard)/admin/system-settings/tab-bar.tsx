'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

// Vertical master–detail nav. Six functional DOMAINS (§7); each domain page
// composes its settings as cards. The active domain renders on the right
// (the layout's `children`).
const DOMAINS = [
  { id: 'appearance', icon: 'pi-palette' },
  { id: 'access', icon: 'pi-sign-in' },
  { id: 'localization', icon: 'pi-globe' },
  { id: 'performance', icon: 'pi-bolt' },
  { id: 'data', icon: 'pi-search' },
  { id: 'files', icon: 'pi-folder' },
] as const;

export function SettingsNav() {
  const pathname = usePathname();
  const t = useTranslations('adminPages.systemSettings.domains');
  return (
    <nav className="ss-nav" aria-label="System settings">
      {DOMAINS.map((domain) => {
        const href = `/admin/system-settings/${domain.id}`;
        const active = pathname?.startsWith(href) ?? false;
        return (
          <Link
            key={domain.id}
            href={href}
            className={`ss-nav-item${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <i className={`pi ${domain.icon}`} aria-hidden="true" />
            <span>{t(domain.id)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
