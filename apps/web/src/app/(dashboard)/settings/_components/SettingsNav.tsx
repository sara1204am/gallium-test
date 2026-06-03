'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface NavItem {
  href: string;
  label: string;
  /** PrimeIcons class, e.g. 'pi pi-user'. */
  icon: string;
}

export function SettingsNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(href + '/');
  }

  return (
    <nav
      aria-label="Settings"
      className="flex flex-row gap-1 overflow-x-auto md:flex-col md:overflow-visible"
    >
      {items.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={[
              'flex items-center gap-2 whitespace-nowrap rounded-[var(--radius)] px-3 py-2 text-sm no-underline transition-colors',
              active
                ? 'font-semibold text-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_10%,transparent)]'
                : 'text-[var(--color-fg)] hover:bg-[var(--color-surface)]',
            ].join(' ')}
          >
            <i className={`${item.icon} text-base`} aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
