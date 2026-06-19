'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

// Vertical master–detail nav: the options live on the left, the active section
// renders on the right (the layout's `children`).
const TABS = [
  { id: 'themes', icon: 'pi-palette' },
  { id: 'language', icon: 'pi-language' },
  { id: 'branding', icon: 'pi-image' },
  { id: 'login', icon: 'pi-sign-in' },
  { id: 'uploads', icon: 'pi-upload' },
  { id: 'search', icon: 'pi-search' },
  { id: 'ux', icon: 'pi-desktop' },
  { id: 'performance', icon: 'pi-bolt' },
  { id: 'region', icon: 'pi-map-marker' },
] as const;

export function SettingsNav() {
  const pathname = usePathname();
  const t = useTranslations('adminPages.systemSettings.tabs');
  return (
    <nav className="ss-nav" aria-label="System settings">
      {TABS.map((tab) => {
        const href = `/admin/system-settings/${tab.id}`;
        const active = pathname?.startsWith(href) ?? false;
        return (
          <Link
            key={tab.id}
            href={href}
            className={`ss-nav-item${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <i className={`pi ${tab.icon}`} aria-hidden="true" />
            <span>{t(tab.id)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
