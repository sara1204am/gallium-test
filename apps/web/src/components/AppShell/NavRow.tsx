'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { NavLink } from './nav-config';
import { SubItem } from './SubItem';

/** A single panel nav row: icon + label, with hover-to-pin star (leaf rows) or
 *  an expand chevron (rows that carry a submenu). */
export function NavRow({
  item,
  label,
  active,
  favorited,
  onToggleFav,
  subItems,
  isOpen,
  onToggleOpen,
  onNavigate,
  pinTitle,
  unpinTitle,
}: {
  item: NavLink;
  label: string;
  active: boolean;
  favorited: boolean;
  onToggleFav: (id: string) => void;
  subItems?: { item: NonNullable<NavLink['children']>[number]; label: string; active: boolean }[];
  isOpen?: boolean;
  onToggleOpen?: (id: string) => void;
  onNavigate?: () => void;
  pinTitle: string;
  unpinTitle: string;
}) {
  const [hov, setHov] = useState(false);
  const hasSub = !!subItems && subItems.length > 0;

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 9,
    padding: '7px 9px 7px 11px',
    borderRadius: 7,
    background: active ? 'var(--rail-active-bg)' : hov ? 'var(--rail-hover-bg)' : 'transparent',
    color: active || hov ? 'var(--rail-text)' : 'var(--rail-text-muted)',
    borderLeft: active ? '2.5px solid var(--rail-active-border)' : '2.5px solid transparent',
    cursor: 'pointer',
    userSelect: 'none',
    transition: 'background .1s, color .1s',
    textDecoration: 'none',
    width: '100%',
    font: 'inherit',
    textAlign: 'left',
  };

  const iconAndLabel = (
    <>
      <i className={item.icon} style={{ fontSize: 17, width: 17, textAlign: 'center', flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: 13.5, fontWeight: active ? 500 : 400, lineHeight: 1.2 }}>{label}</span>
    </>
  );

  return (
    <div style={{ position: 'relative', margin: '1px 0' }}>
      {hasSub ? (
        <button
          type="button"
          onMouseEnter={() => setHov(true)}
          onMouseLeave={() => setHov(false)}
          onClick={() => onToggleOpen?.(item.id)}
          style={{ ...rowStyle, border: 'none' }}
        >
          {iconAndLabel}
          <i
            className={isOpen ? 'pi pi-chevron-up' : 'pi pi-chevron-down'}
            style={{ fontSize: 12, color: 'var(--rail-text-dim)', opacity: 0.8 }}
          />
        </button>
      ) : (
        <>
          <Link
            href={item.href}
            onClick={onNavigate}
            onMouseEnter={() => setHov(true)}
            onMouseLeave={() => setHov(false)}
            style={{ ...rowStyle, paddingRight: 30 }}
          >
            {iconAndLabel}
          </Link>
          {(favorited || hov) && (
            <button
              type="button"
              onMouseEnter={() => setHov(true)}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onToggleFav(item.id);
              }}
              title={favorited ? unpinTitle : pinTitle}
              aria-label={favorited ? unpinTitle : pinTitle}
              style={{
                position: 'absolute',
                right: 8,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 2,
                borderRadius: 4,
                display: 'flex',
                color: favorited ? 'var(--rail-acc)' : 'var(--rail-text-dim)',
              }}
            >
              <i className={favorited ? 'pi pi-star-fill' : 'pi pi-star'} style={{ fontSize: 12 }} />
            </button>
          )}
        </>
      )}

      {hasSub && isOpen && subItems && (
        <div style={{ paddingBottom: 2 }}>
          {subItems.map((s) => (
            <SubItem key={s.item.id} item={s.item} label={s.label} active={s.active} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}
