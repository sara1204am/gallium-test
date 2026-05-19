'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  href: string;
  label: string;
}

export function SettingsNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  function isActive(href: string) {
    return pathname === href || pathname.startsWith(href + '/');
  }

  return (
    <nav style={styles.nav}>
      {items.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            style={{
              ...styles.link,
              ...(active ? styles.linkActive : {}),
            }}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

const styles: Record<string, React.CSSProperties> = {
  nav: { display: 'flex', flexDirection: 'column', gap: 4 },
  link: {
    display: 'block',
    padding: '6px 10px',
    borderRadius: 'var(--radius)',
    fontSize: 14,
    color: 'var(--color-fg)',
    textDecoration: 'none',
  },
  linkActive: {
    backgroundColor: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    fontWeight: 600,
  },
};
