'use client';

// Form Engine — FormEngineNav.
//
// Horizontal sub-tabs for the Form Engine section. Underline-style tabs with the
// active one in the accent color (see `.fe-nav-link.is-active`). Icons are
// PrimeIcons. Per the Claude Design prototype (tmp/form_engine/src/app.jsx) the
// section sub-nav has ONLY two tabs:
//
//   Dashboard → /admin/form-engine            (pi pi-th-large)
//   Workbench → /admin/form-engine/workbench  (pi pi-inbox)
//
// The Editor (`editor/[formUid]`) is reached from the Workbench, so it has no
// static tab here. There are no Catalogs / Services / Reviewer tabs.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

interface NavItem {
  href: string;
  icon: string;
  labelKey: 'dashboard' | 'workbench';
}

const NAV: NavItem[] = [
  { href: '/admin/form-engine', icon: 'pi pi-th-large', labelKey: 'dashboard' },
  {
    href: '/admin/form-engine/workbench',
    icon: 'pi pi-inbox',
    labelKey: 'workbench',
  },
];

/** The dashboard tab matches its exact path; the rest match the prefix too. */
function isActive(href: string, pathname: string): boolean {
  if (href === '/admin/form-engine') return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function FormEngineNav() {
  const t = useTranslations('formEngine.nav');
  const pathname = usePathname();

  return (
    <nav className="fe-nav" aria-label={t('ariaLabel')}>
      {NAV.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`fe-nav-link${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <i className={item.icon} aria-hidden />
            {t(item.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
