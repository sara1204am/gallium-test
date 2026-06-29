'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

interface TabDef {
  href: string;
  labelKey: 'navProfile' | 'navSecurity' | 'navPushNotifications' | 'navBugReports' | 'navAbout';
  icon: string;
}

const TABS: TabDef[] = [
  { href: '/settings/profile', labelKey: 'navProfile', icon: 'pi pi-user' },
  { href: '/settings/security', labelKey: 'navSecurity', icon: 'pi pi-shield' },
  { href: '/settings/push-notifications', labelKey: 'navPushNotifications', icon: 'pi pi-bell' },
  { href: '/settings/bug-reports', labelKey: 'navBugReports', icon: 'pi pi-bug' },
  { href: '/settings/about', labelKey: 'navAbout', icon: 'pi pi-info-circle' },
];

/**
 * Horizontal tab bar for the settings sub-sections (matches the prototype's
 * `settings-tabs2`: icon + label, active tab has a 2px primary underline).
 * Sits on a bottom border and scrolls horizontally on narrow viewports.
 */
export function SettingsTabs() {
  const pathname = usePathname();
  const t = useTranslations('dashboardPages.settings');

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <nav
      aria-label={t('heading')}
      className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-border)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {TABS.map((tab) => {
        const active = isActive(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={[
              'flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm no-underline transition-colors',
              active
                ? 'border-[var(--color-primary)] font-semibold text-[var(--color-primary)]'
                : 'border-transparent text-[var(--color-muted)] hover:text-[var(--color-fg)]',
            ].join(' ')}
          >
            <i className={`${tab.icon} text-base`} aria-hidden="true" />
            {t(tab.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
