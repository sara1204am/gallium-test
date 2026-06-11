'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, type CSSProperties } from 'react';
import { Icon, type IconName } from './ui';

type TabKey = 'translations' | 'config' | 'versions' | 'history' | 'flashcards';

interface TabDef {
  id: TabKey;
  href: string;
  icon: IconName;
}

const TAB_ITEMS: readonly TabDef[] = [
  { id: 'translations', href: '/admin/translations', icon: 'language' },
  { id: 'config', href: '/admin/translations/config', icon: 'settings' },
  { id: 'versions', href: '/admin/translations/versions', icon: 'versions' },
  { id: 'history', href: '/admin/translations/history', icon: 'history' },
  { id: 'flashcards', href: '/admin/translations/flashcards', icon: 'zap' },
];

/**
 * Sticky tab bar — five top-level sections matching the redesign prototype
 * (main.jsx `TABS` / `TabsBar`): icon + label, accent text + 2px accent bottom
 * border for the active tab. The active tab is derived from the pathname (the
 * `translations` landing page is the root tab; the rest match by prefix).
 */
export function TabsBar() {
  const pathname = usePathname();
  const t = useTranslations('translationManager.shell.tabs');
  const tAria = useTranslations('translationManager.shell.aria');
  const activeRef = useRef<HTMLAnchorElement | null>(null);

  // Keep the active tab visible inside the horizontally-scrolling bar.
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
        gap: 2,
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
          tab.href === '/admin/translations'
            ? pathname === tab.href
            : pathname.startsWith(tab.href);
        const style: CSSProperties = {
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          padding: '11px 15px',
          fontSize: 13.5,
          fontWeight: 600,
          color: isActive ? 'var(--tm-accent)' : 'var(--tm-text-2)',
          textDecoration: 'none',
          borderBottom: isActive ? '2px solid var(--tm-accent)' : '2px solid transparent',
          fontFamily: 'var(--tm-font)',
          whiteSpace: 'nowrap',
          transition: 'color 0.12s',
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
            <Icon name={tab.icon} size={16} color="currentColor" />
            {t(tab.id)}
          </Link>
        );
      })}
    </div>
  );
}
