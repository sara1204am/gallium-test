'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { AuthUser } from '@/lib/api/auth';
import { UserAvatar } from '@/components/UserAvatar';
import { BUNDLE_VERSION } from '@/lib/api/version';
import { useVersionStatus } from '@/hooks/useVersionStatus';

interface ProfileMenuProps {
  user: AuthUser;
  onSignOut: () => void;
  onClose: () => void;
}

// Self-contained popover surface for the redesigned sidebar profile menu. The
// parent positions it absolutely; this component only renders the chrome,
// handles outside-click / Escape dismissal, and emits onSignOut / onClose.
export function ProfileMenu({ user, onSignOut, onClose }: ProfileMenuProps) {
  const t = useTranslations('navigation');
  const ref = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<'settings' | 'signout' | null>(null);
  const { updateAvailable } = useVersionStatus({ poll: false });

  // Outside-click + Escape dismissal (mirrors portal/ui/Menu.tsx Dropdown).
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  const displayName = fullName || user.email;
  const role = user.roles?.[0];

  const rowBase: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '8px 10px',
    borderRadius: 'var(--g-radius)',
    fontSize: 13,
    width: '100%',
    textAlign: 'left',
    cursor: 'pointer',
    transition: 'background .12s ease, color .12s ease',
  };

  return (
    <div
      ref={ref}
      role="menu"
      style={{
        width: 240,
        background: 'var(--g-surface)',
        border: '1px solid var(--g-border)',
        borderRadius: 'var(--g-radius-lg)',
        boxShadow: 'var(--g-shadow-pop)',
        overflow: 'hidden',
        animation: 'gProfileMenuIn .18s cubic-bezier(0.34,1.56,0.64,1)',
      }}
    >
      <style>{`
        @keyframes gProfileMenuIn {
          from { opacity: 0; transform: translateY(8px) scale(.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      {/* User card */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: 14,
          borderBottom: '1px solid var(--g-border)',
        }}
      >
        <UserAvatar user={user} size="md" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontWeight: 600,
              fontSize: 14,
              color: 'var(--g-text)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {displayName}
          </div>
          <div
            style={{
              fontSize: 12,
              color: 'var(--g-muted)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {user.email}
          </div>
          {role ? (
            <span
              style={{
                display: 'inline-block',
                fontSize: 10,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '.04em',
                padding: '2px 7px',
                borderRadius: 99,
                background: 'var(--g-primary-soft)',
                color: 'var(--g-primary)',
                marginTop: 4,
              }}
            >
              {role}
            </span>
          ) : null}
        </div>
      </div>

      {/* Menu items */}
      <div style={{ padding: 6 }}>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: '.05em',
            textTransform: 'uppercase',
            color: 'var(--g-muted)',
            padding: '8px 10px 4px',
          }}
        >
          {t('profile.account')}
        </div>

        <Link
          href="/settings/profile"
          role="menuitem"
          onClick={onClose}
          onMouseEnter={() => setHovered('settings')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...rowBase,
            textDecoration: 'none',
            color: hovered === 'settings' ? 'var(--g-text)' : 'var(--g-text-2)',
            background: hovered === 'settings' ? 'var(--g-surface-2)' : 'transparent',
          }}
        >
          <i className="pi pi-cog" />
          {t('profile.settings')}
        </Link>

        <div style={{ height: 1, background: 'var(--g-border)', margin: '4px 6px' }} />

        <button
          type="button"
          role="menuitem"
          onClick={onSignOut}
          onMouseEnter={() => setHovered('signout')}
          onMouseLeave={() => setHovered(null)}
          style={{
            ...rowBase,
            border: 'none',
            color: 'var(--g-danger)',
            background: hovered === 'signout' ? 'var(--g-danger-bg)' : 'transparent',
          }}
        >
          <i className="pi pi-sign-out" />
          {t('profile.signOut')}
        </button>

        <div style={{ height: 1, background: 'var(--g-border)', margin: '4px 6px' }} />

        <div style={{ padding: '6px 10px' }}>
          <div style={{ fontSize: 12, color: 'var(--g-muted)' }}>
            {t('profile.version', { version: BUNDLE_VERSION })}
          </div>
          {updateAvailable ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => window.location.reload()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                marginTop: 6,
                padding: '3px 9px',
                border: 'none',
                borderRadius: 99,
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                background: 'var(--g-primary-soft)',
                color: 'var(--g-primary)',
              }}
            >
              <i className="pi pi-refresh" style={{ fontSize: 11 }} />
              {t('profile.updateAvailable')}
              <span style={{ textDecoration: 'underline' }}>{t('profile.reload')}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
