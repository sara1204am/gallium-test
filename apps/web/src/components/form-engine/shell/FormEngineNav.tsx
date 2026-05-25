'use client';

// Form Engine — FormEngineNav (spec §2).
//
// Horizontal sub-tabs for the Form Engine section. Underline-style tabs with the
// active one in the primary color (see `.fe-nav-link.is-active`). Icons are
// PrimeIcons.
//
//   Dashboard → /admin/form-engine        (pi pi-th-large)
//   Workbench → /admin/form-engine/workbench (pi pi-inbox)
//   Catalogs  → /admin/form-engine/catalogs  (pi pi-tags)
//   Services  → /admin/form-engine/services  (pi pi-sitemap)
//
// The Editor (`editor/[formUid]`) and Reviewer (`reviewer/[formUid]`) routes are
// dynamic and reached from the Workbench, so they have no static tab here.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

interface NavItem {
  href: string;
  icon: string;
  labelKey: 'dashboard' | 'workbench' | 'catalogs' | 'services';
}

const NAV: NavItem[] = [
  { href: '/admin/form-engine', icon: 'pi pi-th-large', labelKey: 'dashboard' },
  {
    href: '/admin/form-engine/workbench',
    icon: 'pi pi-inbox',
    labelKey: 'workbench',
  },
  {
    href: '/admin/form-engine/catalogs',
    icon: 'pi pi-tags',
    labelKey: 'catalogs',
  },
  {
    href: '/admin/form-engine/services',
    icon: 'pi pi-sitemap',
    labelKey: 'services',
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
