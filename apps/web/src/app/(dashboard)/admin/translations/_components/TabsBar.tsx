'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { CSSProperties } from 'react';

const TAB_ITEMS = [
  { id: 'translations', label: 'Translations', href: '/admin/translations' },
  { id: 'languages', label: 'Languages', href: '/admin/translations/languages' },
  { id: 'versions', label: 'Versions', href: '/admin/translations/versions' },
  { id: 'history', label: 'History', href: '/admin/translations/history' },
  { id: 'shared', label: 'Shared', href: '/admin/translations/shared' },
  { id: 'glossary', label: 'Glossary', href: '/admin/translations/glossary' },
  { id: 'ai-reports', label: 'AI Reports', href: '/admin/translations/ai-reports' },
  { id: 'settings', label: 'Settings', href: '/admin/translations/settings' },
] as const;

/**
 * Sticky tab bar — Phase 2 now wires each tab to its own route. The active
 * tab is derived from the pathname (last segment match with the `translations`
 * landing page treated as the root tab).
 */
export function TabsBar() {
  const pathname = usePathname();
  return (
    <div
      style={{
        background: '#fff',
        borderBottom: '1px solid var(--tm-border)',
        display: 'flex',
        gap: 0,
        padding: '0 20px',
        position: 'sticky',
        top: 0,
        zIndex: 30,
      }}
      role="tablist"
    >
      {TAB_ITEMS.map((t) => {
        const isActive = t.href === '/admin/translations' ? pathname === t.href : pathname.startsWith(t.href);
        const style: CSSProperties = {
          padding: '10px 14px',
          fontSize: 13,
          fontWeight: isActive ? 600 : 400,
          color: isActive ? 'var(--tm-accent)' : 'var(--tm-text-3)',
          textDecoration: 'none',
          borderBottom: isActive ? '2px solid var(--tm-accent)' : '2px solid transparent',
          fontFamily: 'var(--tm-font)',
          transition: 'all 0.15s',
          marginBottom: -1,
        };
        return (
          <Link href={t.href} key={t.id} role="tab" aria-selected={isActive} style={style}>
            {t.label}
            {t.id === 'translations' && (
              <span
                style={{
                  marginLeft: 5,
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: isActive ? 'var(--tm-accent)' : '#d1d5db',
                  display: 'inline-block',
                  verticalAlign: 'middle',
                }}
              />
            )}
          </Link>
        );
      })}
    </div>
  );
}
