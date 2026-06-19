'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

const TABS = [
  'themes',
  'language',
  'branding',
  'login',
  'uploads',
  'search',
  'ux',
  'performance',
  'region',
] as const;

export function TabBar() {
  const pathname = usePathname();
  const t = useTranslations('adminPages.systemSettings.tabs');
  return (
    <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border)', paddingInline: 24 }}>
      {TABS.map((tab) => {
        const href = `/admin/system-settings/${tab}`;
        const active = pathname?.startsWith(href);
        return (
          <Link
            key={tab}
            href={href}
            style={{
              padding: '14px 16px 12px',
              fontSize: 13,
              fontWeight: active ? 600 : 400,
              color: active ? 'var(--color-primary)' : 'var(--color-muted)',
              borderBottom: `2px solid ${active ? 'var(--color-primary)' : 'transparent'}`,
              marginBottom: -1,
              textDecoration: 'none',
            }}
          >
            {t(tab)}
          </Link>
        );
      })}
    </div>
  );
}
