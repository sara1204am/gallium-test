'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { logout, me, type AuthUser } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { isSuperAdmin } from '@ga10/shared';
import { NotificationBell } from '@/components/NotificationBell/NotificationBell';
import { WsStatusBanner } from '@/components/WsStatusBanner';
import { ThemeSelector } from '@/components/ThemeSelector';
import { LanguageSelector } from '@/components/LanguageSelector';
import { OfflineBadge } from '@/components/OfflineBadge';
import { ConnectivityBanner } from '@/components/ConnectivityBanner';
import { UserAvatar } from '@/components/UserAvatar';
import { PresetLogoMark, type BrandingPreset } from '@/components/PresetLogoMark';
import { SessionExpiredModal } from '@/components/SessionExpiredModal';
import { installForceLogoutHandler } from '@/lib/sync/force-logout';

interface BrandingData {
  logoH: string | null;
  logoV: string | null;
  platformName: string;
  preset: BrandingPreset | null;
}

function useSystemBranding(): BrandingData {
  const [data, setData] = useState<BrandingData>({ logoH: null, logoV: null, platformName: 'Gallium', preset: null });
  useEffect(() => {
    fetch('/api/system/branding', { credentials: 'include', cache: 'no-store' })
      .then((r) => r.ok ? r.json() : null)
      .then((b: { logoH?: string | null; logoV?: string | null; platformName?: string; preset?: string | null } | null) => {
        if (b) {
          setData({
            logoH: b.logoH ?? null,
            logoV: b.logoV ?? null,
            platformName: b.platformName ?? 'Gallium',
            preset: (b.preset as BrandingPreset | null) ?? null,
          });
        }
      })
      .catch(() => null);
  }, []);
  return data;
}

/* ── Navigation definition ─────────────────────────────────────────────────── */

type NavLink = { kind: 'link'; href: string; icon: string; labelKey: string; badge?: string; superadminOnly?: boolean };
type NavSection = { kind: 'section'; sectionKey: string };
type NavDivider = { kind: 'divider' };
type NavEntry = NavLink | NavSection | NavDivider;

const NAV: NavEntry[] = [
  { kind: 'link', href: '/', icon: 'pi pi-home', labelKey: 'dashboard' },

  { kind: 'section', sectionKey: 'operations' },
  { kind: 'link', href: '/beneficiaries', icon: 'pi pi-users', labelKey: 'beneficiaries' },
  { kind: 'section', sectionKey: 'tools' },
  { kind: 'link', href: '/dms', icon: 'pi pi-folder-open', labelKey: 'documents' },
  { kind: 'link', href: '/reports', icon: 'pi pi-chart-bar', labelKey: 'reports' },
  { kind: 'link', href: '/reports-builder', icon: 'pi pi-palette', labelKey: 'reportDesigner' },
  { kind: 'link', href: '/library', icon: 'pi pi-book', labelKey: 'library' },
  { kind: 'link', href: '/address-book', icon: 'pi pi-id-card', labelKey: 'directory' },

  { kind: 'section', sectionKey: 'administration' },
  // Content
  { kind: 'link', href: '/admin/form-engine', icon: 'pi pi-pencil', labelKey: 'formEngine' },
  { kind: 'link', href: '/admin/catalogs', icon: 'pi pi-tag', labelKey: 'catalogs' },
  { kind: 'link', href: '/admin/offices', icon: 'pi pi-building', labelKey: 'offices' },
  // Users & compliance
  { kind: 'link', href: '/admin/users', icon: 'pi pi-user', labelKey: 'users' },
  { kind: 'link', href: '/admin/alerts', icon: 'pi pi-bell', labelKey: 'alerts' },
  { kind: 'link', href: '/admin/consent', icon: 'pi pi-check-circle', labelKey: 'consents' },
  // Data operations
  { kind: 'link', href: '/admin/import', icon: 'pi pi-upload', labelKey: 'import' },
  { kind: 'link', href: '/admin/anonymizer', icon: 'pi pi-lock', labelKey: 'anonymizer' },
  { kind: 'link', href: '/admin/retention', icon: 'pi pi-clock', labelKey: 'retention' },
  // System
  { kind: 'link', href: '/admin/queues', icon: 'pi pi-server', labelKey: 'queues' },
  { kind: 'link', href: '/admin/logs', icon: 'pi pi-list', labelKey: 'logs' },
  { kind: 'link', href: '/admin/bug-reports', icon: 'pi pi-megaphone', labelKey: 'bugReports' },
  { kind: 'link', href: '/admin/translations', icon: 'pi pi-language', labelKey: 'translations' },
  { kind: 'link', href: '/admin/system-settings', icon: 'pi pi-sliders-h', labelKey: 'systemSettings', superadminOnly: true },

  { kind: 'divider' },
  { kind: 'link', href: '/ai', icon: 'pi pi-star', labelKey: 'aiAgent' },
  { kind: 'link', href: '/notifications', icon: 'pi pi-bell', labelKey: 'notifications' },
  { kind: 'link', href: '/settings/profile', icon: 'pi pi-cog', labelKey: 'settings' },
];

/* ── Helpers ────────────────────────────────────────────────────────────────── */

function isActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(href + '/');
}

/* ── Sidebar nav items ─────────────────────────────────────────────────────── */

function SidebarNav({ pathname, isSuperadmin, collapsed }: { pathname: string; isSuperadmin: boolean; collapsed: boolean }) {
  const t = useTranslations('navigation');
  return (
    <nav className={['flex-1 overflow-y-auto py-2 space-y-0.5', collapsed ? 'px-2' : 'px-3'].join(' ')}>
      {NAV.map((entry, i) => {
        if (entry.kind === 'section') {
          if (collapsed) {
            return <div key={`s-${i}`} className="my-2 border-t border-white/15" />;
          }
          return (
            <p
              key={`s-${i}`}
              className="px-3 pb-1 pt-5 text-[10px] font-semibold uppercase tracking-wider first:pt-2 select-none opacity-50"
              style={{ color: 'var(--color-primary-fg)' }}
            >
              {t(`sections.${entry.sectionKey}`)}
            </p>
          );
        }
        if (entry.kind === 'divider') {
          return <div key={`d-${i}`} className="my-2 border-t border-white/20" />;
        }
        if (entry.superadminOnly && !isSuperadmin) return null;
        const active = isActive(entry.href, pathname);
        const label = t(`items.${entry.labelKey}`);
        return (
          <Link
            key={entry.href}
            href={entry.href}
            title={collapsed ? label : undefined}
            className={[
              'flex items-center rounded-lg text-sm transition-all no-underline',
              collapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2',
              active
                ? 'bg-white/20 font-medium'
                : 'opacity-75 hover:opacity-100 hover:bg-white/15',
            ].join(' ')}
            style={{ color: 'var(--color-primary-fg)' }}
          >
            <i
              className={[
                entry.icon,
                'w-4 text-center shrink-0 text-[15px]',
                active ? '' : 'opacity-80',
              ].join(' ')}
            />
            {!collapsed && <span className="flex-1">{label}</span>}
            {!collapsed && entry.badge && (
              <span style={{ fontSize: 9, fontWeight: 700, background: 'rgba(255,255,255,0.22)', padding: '2px 6px', borderRadius: 8, color: 'var(--color-primary-fg)' }}>
                {entry.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/* ── Sidebar ────────────────────────────────────────────────────────────────── */

interface SidebarProps {
  open: boolean;
  collapsed: boolean;
  pathname: string;
  user: AuthUser | null;
  onClose: () => void;
  onSignOut: () => void;
}

function Sidebar({ open, collapsed, pathname, user, onClose, onSignOut }: SidebarProps) {
  const t = useTranslations('navigation');
  const { logoH, logoV, platformName, preset } = useSystemBranding();
  const displayName = user
    ? [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email
    : '…';
  const roleLabel = user?.roles?.[0] ?? '';

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-20 bg-black/30 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={[
          'fixed inset-y-0 left-0 z-30 flex flex-col border-r border-white/20',
          'transition-all duration-200 ease-in-out',
          'lg:relative lg:translate-x-0 lg:z-auto',
          // Mobile: always w-60, slides off-screen when closed.
          // Desktop: collapses to w-16 (icons only) or expands to w-60.
          collapsed ? 'w-60 lg:w-16' : 'w-60',
          open ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        style={{ background: 'var(--color-primary)' }}
      >
        {/* Brand header
            Expanded: visual + platformName text side-by-side.
            Collapsed: only the visual (logo / mark / letter), centered.
            Visual priority: logoH > logoV > preset > letterform. */}
        <div className={['flex items-center h-14 border-b border-white/20 shrink-0', collapsed ? 'justify-center px-2' : 'gap-2.5 px-4'].join(' ')}>
          {logoH ? (
            <div className={collapsed ? 'w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center overflow-hidden' : 'shrink-0'}>
              <img
                src={logoH}
                alt={platformName}
                style={collapsed
                  ? { width: '100%', height: '100%', objectFit: 'contain' }
                  : { maxHeight: 32, maxWidth: '100%', objectFit: 'contain' }}
              />
            </div>
          ) : logoV ? (
            <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0 overflow-hidden">
              <img src={logoV} alt="" className="w-full h-full object-contain" />
            </div>
          ) : preset ? (
            <PresetLogoMark preset={preset} size={28} letter={platformName.charAt(0).toUpperCase()} />
          ) : (
            <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center shrink-0 overflow-hidden">
              <span className="text-white font-bold text-sm select-none">{platformName.charAt(0).toUpperCase()}</span>
            </div>
          )}
          {!collapsed && (
            <span className="font-semibold text-[15px] truncate" style={{ color: 'var(--color-primary-fg)' }}>{platformName}</span>
          )}
        </div>

        {/* Nav */}
        <SidebarNav pathname={pathname} isSuperadmin={isSuperAdmin(user?.roles ?? [])} collapsed={collapsed} />

        {/* User footer */}
        <div className={['shrink-0 border-t border-white/20', collapsed ? 'p-2' : 'p-3'].join(' ')}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-2 py-1">
              {user && <UserAvatar user={user} size="sm" />}
              <button
                type="button"
                onClick={onSignOut}
                title={`${displayName} — ${t('signOut')}`}
                className="p-1.5 rounded-md opacity-60 hover:opacity-100 hover:bg-white/15 transition-all"
                style={{ color: 'var(--color-primary-fg)' }}
                aria-label={t('signOut')}
              >
                <i className="pi pi-sign-out text-sm" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-2 py-1.5">
              {user && <UserAvatar user={user} size="sm" />}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate leading-tight" style={{ color: 'var(--color-primary-fg)' }}>{displayName}</p>
                {roleLabel && (
                  <p className="text-[11px] truncate leading-tight opacity-60" style={{ color: 'var(--color-primary-fg)' }}>{roleLabel}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title={t('signOut')}
                className="p-1.5 rounded-md opacity-60 hover:opacity-100 hover:bg-white/15 transition-all flex-shrink-0"
                style={{ color: 'var(--color-primary-fg)' }}
                aria-label={t('signOut')}
              >
                <i className="pi pi-sign-out text-sm" />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

/* ── AppShell ───────────────────────────────────────────────────────────────── */

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('navigation');
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  /* Start open on large screens + restore collapsed preference */
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    setSidebarOpen(mq.matches);
    try {
      setSidebarCollapsed(localStorage.getItem('ga10-sidebar-collapsed') === 'true');
    } catch { /* storage unavailable */ }
    const handler = (e: MediaQueryListEvent) => setSidebarOpen(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  /* Close on navigation (mobile only) */
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    if (!mq.matches) setSidebarOpen(false);
  }, [pathname]);

  /* Hamburger toggle: desktop collapses, mobile drawer */
  const onToggleSidebar = useCallback(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    if (mq.matches) {
      setSidebarCollapsed((c) => {
        const next = !c;
        try { localStorage.setItem('ga10-sidebar-collapsed', String(next)); } catch { /* ignore */ }
        return next;
      });
    } else {
      setSidebarOpen((o) => !o);
    }
  }, []);

  /* Fetch user once */
  const fetchUser = useCallback(async () => {
    try {
      const r = await me();
      setUser(r.user);
    } catch (err) {
      // 401 is handled by call() in client.ts (triggers login redirect).
      // For any other error, stay silent — auth is enforced by middleware.
      if (!(err instanceof ApiError && err.status === 401)) {
        console.error('AppShell: failed to load user', err);
      }
    }
  }, []);

  useEffect(() => { void fetchUser(); }, [fetchUser]);

  /* AUTH-007 — install the WS force_logout handler (wipe + redirect). */
  useEffect(() => installForceLogoutHandler(), []);

  async function onSignOut() {
    try { await logout(); } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-950 overflow-hidden">
      <Sidebar
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        pathname={pathname}
        user={user}
        onClose={() => setSidebarOpen(false)}
        onSignOut={onSignOut}
      />

      {/* Right column: topbar + content */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="h-14 flex items-center gap-2 px-4 bg-white dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-2 rounded-md text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label={sidebarOpen ? t('closeMenu') : t('openMenu')}
            aria-expanded={!sidebarCollapsed}
          >
            <i className="pi pi-bars" />
          </button>

          <div className="flex-1" />

          {/* Command palette trigger */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('commandpalette:open'))}
            className="hidden md:flex items-center gap-2 px-3 py-1.5 mr-2 rounded-md border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-sm"
            aria-label={t('search.open')}
          >
            <i className="pi pi-search text-xs" aria-hidden="true" />
            <span>{t('search.placeholder')}</span>
            <kbd className="ml-2 px-1.5 py-0.5 text-[10px] font-mono rounded bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
              ⌘K
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('commandpalette:open'))}
            className="md:hidden p-2 rounded-md text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label={t('search.open')}
          >
            <i className="pi pi-search" aria-hidden="true" />
          </button>

          {/* Offline sync indicator */}
          <OfflineBadge />

          {/* Notification bell */}
          <NotificationBell />

          {/* Theme selector */}
          <ThemeSelector />

          {/* Language selector */}
          <LanguageSelector />

          {/* AI Agent shortcut */}
          <Link
            href="/ai"
            title={t('items.aiAgent')}
            className="p-2 rounded-md text-gray-400 dark:text-gray-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950 transition-colors no-underline"
          >
            <i className="pi pi-star" />
          </Link>

          {/* Settings shortcut */}
          <Link
            href="/settings/profile"
            title={t('items.settings')}
            className="p-2 rounded-md text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors no-underline"
          >
            <i className="pi pi-cog" />
          </Link>
        </header>

        {/* Global connectivity / sync banner (UX-003) */}
        <ConnectivityBanner />

        {/* WS connectivity banner */}
        <WsStatusBanner />

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>

      {/* AUTH-007 — blocking dialog when the session expires (silent refresh failed) */}
      <SessionExpiredModal />
    </div>
  );
}
