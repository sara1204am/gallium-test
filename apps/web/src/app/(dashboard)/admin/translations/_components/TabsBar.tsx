'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type CSSProperties } from 'react';

type TabKey =
  | 'translations'
  | 'languages'
  | 'versions'
  | 'history'
  | 'shared'
  | 'glossary'
  | 'aiReports'
  | 'settings';

interface TabDef {
  id: TabKey;
  href: string;
}

const TAB_ITEMS: readonly TabDef[] = [
  { id: 'translations', href: '/admin/translations' },
  { id: 'languages', href: '/admin/translations/languages' },
  { id: 'versions', href: '/admin/translations/versions' },
  { id: 'history', href: '/admin/translations/history' },
  { id: 'shared', href: '/admin/translations/shared' },
  { id: 'glossary', href: '/admin/translations/glossary' },
  { id: 'aiReports', href: '/admin/translations/ai-reports' },
  { id: 'settings', href: '/admin/translations/settings' },
];

/**
 * Sticky tab bar — Phase 2 now wires each tab to its own route. The active
 * tab is derived from the pathname (last segment match with the `translations`
 * landing page treated as the root tab).
 */
export function TabsBar() {
  const pathname = usePathname();
  const t = useTranslations('translationManager.shell.tabs');
  const tAria = useTranslations('translationManager.shell.aria');
  const activeRef = useRef<HTMLAnchorElement | null>(null);

  // P1-3: keep the active tab visible inside the horizontally-scrolling bar.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [pathname]);

  return (
    <div
      className="tm-tabs"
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
      aria-label={tAria('tabList')}
    >
      {TAB_ITEMS.map((tab) => {
        const isActive =
          tab.href === '/admin/translations' ? pathname === tab.href : pathname.startsWith(tab.href);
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
          <Link
            href={tab.href}
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            ref={isActive ? activeRef : undefined}
            style={style}
          >
            {t(tab.id)}
            {tab.id === 'translations' && (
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
                aria-hidden="true"
              />
            )}
          </Link>
        );
      })}
    </div>
  );
}
