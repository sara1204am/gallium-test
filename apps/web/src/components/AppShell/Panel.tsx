'use client';

import type { AuthUser } from '@/lib/api/auth';
import { UserAvatar } from '@/components/UserAvatar';
import type { NavCategory } from './nav-config';
import { isActive } from './nav-config';
import { NavRow } from './NavRow';

/** The 208px panel: category header (label + collapse), scrollable NavRow list,
 *  and a footer that opens the profile menu. */
export function Panel({
  category,
  label,
  pathname,
  favorites,
  onToggleFav,
  openSubs,
  onToggleOpen,
  onCollapse,
  onNavigate,
  onOpenProfile,
  user,
  displayName,
  roleLabel,
  t,
  labels,
}: {
  category: NavCategory;
  label: string;
  pathname: string;
  favorites: string[];
  onToggleFav: (id: string) => void;
  openSubs: Record<string, boolean>;
  onToggleOpen: (id: string) => void;
  onCollapse: () => void;
  onNavigate?: () => void;
  onOpenProfile: () => void;
  user: AuthUser | null;
  displayName: string;
  roleLabel: string;
  t: (key: string) => string;
  labels: { collapse: string; pin: string; unpin: string };
}) {
  return (
    <div
      style={{
        width: 208,
        background: 'var(--rail-bg)',
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--rail-border)',
        flexShrink: 0,
        minHeight: 0,
      }}
    >
      {/* Header */}
      <div
        style={{
          flexShrink: 0,
          padding: '14px 12px 10px',
          borderBottom: '1px solid var(--rail-border)',
          background: 'var(--rail-hdr)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          {category.pinned && (
            <i className="pi pi-bookmark-fill" style={{ fontSize: 14, color: 'var(--rail-acc)', opacity: 0.9 }} />
          )}
          <span
            style={{
              color: 'var(--rail-text)',
              fontSize: 13,
              fontWeight: 700,
              flex: 1,
              letterSpacing: '-.01em',
            }}
          >
            {label}
          </span>
          <button
            type="button"
            onClick={onCollapse}
            title={labels.collapse}
            aria-label={labels.collapse}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--rail-text-dim)',
              padding: 4,
              borderRadius: 6,
              display: 'flex',
              marginLeft: 2,
            }}
          >
            <i className="pi pi-chevron-left" style={{ fontSize: 14 }} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div
        style={{ flex: 1, overflowY: 'auto', padding: '5px 6px', minHeight: 0 }}
      >
        {category.items.map((item) => {
          const childActive = item.children?.some((c) => isActive(c.href, pathname)) ?? false;
          const subItems = item.children?.map((c) => ({
            item: c,
            label: t(c.labelKey),
            active: isActive(c.href, pathname),
          }));
          return (
            <NavRow
              key={item.id}
              item={item}
              label={t(item.labelKey)}
              active={isActive(item.href, pathname) || childActive}
              favorited={favorites.includes(item.id)}
              onToggleFav={onToggleFav}
              subItems={subItems}
              isOpen={!!openSubs[item.id]}
              onToggleOpen={onToggleOpen}
              onNavigate={onNavigate}
              pinTitle={labels.pin}
              unpinTitle={labels.unpin}
            />
          );
        })}
      </div>

      {/* Footer → profile */}
      <button
        type="button"
        onClick={onOpenProfile}
        title={t('profile.account')}
        style={{
          flexShrink: 0,
          borderTop: '1px solid var(--rail-border)',
          padding: '10px 12px',
          background: 'var(--rail-hdr)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          width: '100%',
          border: 'none',
          textAlign: 'left',
        }}
      >
        {user && <UserAvatar user={user} size="sm" />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              color: 'var(--rail-text)',
              fontWeight: 600,
              fontSize: 12.5,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {displayName}
          </div>
          {roleLabel && <div style={{ color: 'var(--rail-text-muted)', fontSize: 11 }}>{roleLabel}</div>}
        </div>
        <i className="pi pi-chevron-down" style={{ fontSize: 12, color: 'var(--rail-text-dim)' }} />
      </button>
    </div>
  );
}
