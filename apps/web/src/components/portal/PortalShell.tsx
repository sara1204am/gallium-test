'use client';
// PortalShell — sticky header + nav + content area for authenticated portal routes.
// Sticky 64px header with brand, centered nav links (desktop), and right-side
// NotificationBell + UserMenu. Below 768px the center nav collapses and a
// hamburger opens a slide-in Drawer.
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from './ui/Icon';
import { Avatar } from './ui/Avatar';
import { Drawer } from './ui/Drawer';
import { Dropdown, MenuItem, MenuSeparator } from './ui/Menu';
import { usePortalUser } from '@/hooks/portal/usePortalUser';
import { useNotifications } from '@/hooks/portal/useNotifications';
import { portalApi } from '@/lib/api/portal-client';
import { AssistantFab } from './AssistantFab';

// ── Nav config ───────────────────────────────────────────────────────────────

interface NavLink {
  key: string;
  href: string;
  icon: string;
}

const NAV_LINKS: NavLink[] = [
  { key: 'dashboard', href: '/portal', icon: 'home' },
  { key: 'forms', href: '/portal/forms', icon: 'fileText' },
  { key: 'documents', href: '/portal/documents', icon: 'folder' },
  { key: 'library', href: '/portal/library', icon: 'book' },
  { key: 'calendar', href: '/portal/calendar', icon: 'calendar' },
  { key: 'certificates', href: '/portal/certificates', icon: 'award' },
  { key: 'help', href: '/portal/help', icon: 'help' },
];

// ── NotificationBell ─────────────────────────────────────────────────────────

function NotificationBell() {
  const { unreadCount } = useNotifications({ enabled: true });
  const count = unreadCount;
  const router = useRouter();

  return (
    <button
      type="button"
      aria-label="Notifications"
      onClick={() => router.push('/portal/notifications')}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 36,
        height: 36,
        borderRadius: 'var(--r-md)',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        color: 'var(--fg-secondary)',
        transition: 'background 150ms, color 150ms',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = 'var(--bg-subtle)';
        (e.currentTarget as HTMLButtonElement).style.color = 'var(--fg-primary)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
        (e.currentTarget as HTMLButtonElement).style.color = 'var(--fg-secondary)';
      }}
    >
      <Icon name="bell" size={20} />
      {count > 0 && (
        <span
          style={{
            position: 'absolute',
            top: 4,
            right: 4,
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: 'var(--danger)',
            color: '#fff',
            fontSize: 10,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            lineHeight: 1,
          }}
        >
          {count}
        </span>
      )}
    </button>
  );
}

// ── UserMenu ─────────────────────────────────────────────────────────────────

function UserMenu() {
  const t = useTranslations('portal.nav');
  const router = useRouter();
  const { user } = usePortalUser();

  const displayName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'User';
  const email = user?.email ?? '';

  const handleLogout = async () => {
    try {
      await portalApi.post('/api/portal/logout');
    } catch {
      // Swallow — server may have already cleared the cookie
    }
    router.push('/portal/login');
  };

  return (
    <Dropdown
      trigger={
        <button
          type="button"
          aria-label="User menu"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            padding: '4px 6px',
            borderRadius: 'var(--r-md)',
            color: 'var(--fg-primary)',
          }}
        >
          <Avatar name={displayName} size={32} />
        </button>
      }
      align="right"
      width={200}
    >
      {/* Email (disabled info row) */}
      <div
        style={{
          padding: '10px 14px',
          fontSize: 12,
          color: 'var(--fg-tertiary)',
          wordBreak: 'break-all',
        }}
      >
        {email}
      </div>
      <MenuSeparator />
      <MenuItem
        icon="shield"
        onClick={() => router.push('/portal/security')}
      >
        {t('security')}
      </MenuItem>
      <MenuItem
        icon="settings"
        onClick={() => router.push('/portal/settings')}
      >
        {t('settings')}
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon="logout" danger onClick={handleLogout}>
        {t('logout')}
      </MenuItem>
    </Dropdown>
  );
}

// ── Desktop NavLink ───────────────────────────────────────────────────────────

function DesktopNavLink({ link, t }: { link: NavLink; t: (key: string) => string }) {
  const pathname = usePathname();
  // Active: exact match for /portal, prefix match for everything else
  const isActive =
    link.href === '/portal' ? pathname === '/portal' : pathname.startsWith(link.href);

  return (
    <Link
      href={link.href}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 14,
        fontWeight: isActive ? 600 : 400,
        color: isActive ? 'var(--primary)' : 'var(--fg-secondary)',
        textDecoration: 'none',
        padding: '0 4px',
        borderBottom: isActive ? '2px solid var(--primary)' : '2px solid transparent',
        height: 64,
        transition: 'color 150ms',
      }}
    >
      {t(link.key)}
    </Link>
  );
}

// ── Mobile NavLink (inside drawer) ───────────────────────────────────────────

function MobileNavLink({
  link,
  t,
  onClose,
}: {
  link: NavLink;
  t: (key: string) => string;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const isActive =
    link.href === '/portal' ? pathname === '/portal' : pathname.startsWith(link.href);

  return (
    <Link
      href={link.href}
      onClick={onClose}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
        borderRadius: 'var(--r-md)',
        fontSize: 15,
        fontWeight: isActive ? 600 : 400,
        color: isActive ? 'var(--primary)' : 'var(--fg-primary)',
        textDecoration: 'none',
        background: isActive ? 'var(--primary-soft)' : 'transparent',
      }}
    >
      <Icon name={link.icon} size={18} />
      {t(link.key)}
    </Link>
  );
}

// ── PortalShell ───────────────────────────────────────────────────────────────

export interface PortalShellProps {
  children: React.ReactNode;
}

export function PortalShell({ children }: PortalShellProps) {
  const t = useTranslations('portal.nav');
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* ── Responsive nav styles injected inline ── */}
      <style>{`
        .portal-shell-nav { display: flex; }
        @media (max-width: 767px) {
          .portal-shell-nav { display: none !important; }
          .portal-shell-hamburger { display: flex !important; }
        }
      `}</style>

      {/* ── Sticky header ── */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 'var(--z-header)' as React.CSSProperties['zIndex'],
          height: 64,
          background: 'var(--bg-primary)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 var(--pad-page)',
          gap: 16,
        }}
      >
        {/* Brand */}
        <Link
          href="/portal"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            textDecoration: 'none',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'var(--primary)',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 800,
              fontSize: 17,
              color: '#fff',
              flexShrink: 0,
            }}
            aria-hidden
          >
            G
          </div>
          <span
            style={{
              fontWeight: 700,
              fontSize: 15,
              color: 'var(--fg-primary)',
            }}
          >
            Portal
          </span>
        </Link>

        {/* Desktop nav (center) */}
        <nav
          className="portal-shell-nav"
          style={{
            flex: 1,
            alignItems: 'center',
            gap: 4,
            justifyContent: 'center',
          }}
          aria-label="Main navigation"
        >
          {NAV_LINKS.map((link) => (
            <DesktopNavLink key={link.href} link={link} t={t} />
          ))}
        </nav>

        {/* Spacer for desktop when nav is centered */}
        <div style={{ flex: 1 }} className="portal-shell-nav" />

        {/* Hamburger (mobile only) */}
        <button
          type="button"
          className="portal-shell-hamburger"
          aria-label="Open menu"
          onClick={() => setMobileOpen(true)}
          style={{
            display: 'none',
            flex: 1,
            justifyContent: 'flex-end',
            alignItems: 'center',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            color: 'var(--fg-secondary)',
            padding: 4,
          }}
        >
          <Icon name="menu" size={22} />
        </button>

        {/* Right side: notifications + user */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          <NotificationBell />
          <UserMenu />
        </div>
      </header>

      {/* ── Mobile drawer ── */}
      {mobileOpen && (
        <Drawer
          title="Menu"
          onClose={() => setMobileOpen(false)}
          width={280}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {NAV_LINKS.map((link) => (
              <MobileNavLink
                key={link.href}
                link={link}
                t={t}
                onClose={() => setMobileOpen(false)}
              />
            ))}
          </div>
        </Drawer>
      )}

      {/* ── Page content ── */}
      <main style={{ paddingTop: 24 }}>{children}</main>

      {/* ── AI assistant FAB (suppressed on /onboarding) ── */}
      <AssistantFab />
    </>
  );
}
