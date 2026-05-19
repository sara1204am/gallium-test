'use client';

// Form Engine — section navigation.
//
// The horizontal sub-nav for the Form Engine admin section. Links cover the
// dashboard, workbench, catalogs and services index pages.
//
// The editor (`editor/[formUid]`) and reviewer (`reviewer/[formUid]`) routes
// are dynamic — they are reached per-form from the workbench detail pane, so
// they have no static nav entry.

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

interface NavItem {
  href: string;
  icon: string;
  labelKey: string;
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

function isActive(href: string, pathname: string): boolean {
  if (href === '/admin/form-engine') return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function FormEngineNav() {
  const t = useTranslations('formEngine.nav');
  const pathname = usePathname();

  return (
    <nav aria-label={t('ariaLabel')} style={styles.nav}>
      {NAV.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            style={{
              ...styles.link,
              ...(active ? styles.linkActive : {}),
            }}
          >
            <i className={item.icon} style={{ fontSize: 13 }} />
            {t(item.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}

const styles: Record<string, React.CSSProperties> = {
  nav: {
    display: 'flex',
    gap: 4,
    flexWrap: 'wrap',
    borderBottom: '1px solid var(--color-border)',
    marginBottom: 20,
  },
  link: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '8px 12px',
    fontSize: 13,
    fontWeight: 500,
    textDecoration: 'none',
    color: 'var(--color-muted)',
    borderBottom: '2px solid transparent',
  },
  linkActive: {
    color: 'var(--color-primary)',
    borderBottom: '2px solid var(--color-primary)',
  },
};
