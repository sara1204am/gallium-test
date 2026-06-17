'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { NavSubLink } from './nav-config';

/** A submenu child row inside the panel (indented, with a leading dot). */
export function SubItem({
  item,
  label,
  active,
  onNavigate,
}: {
  item: NavSubLink;
  label: string;
  active: boolean;
  onNavigate?: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      className="no-underline"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '5px 9px 5px 28px',
        borderRadius: 6,
        margin: '1px 6px 1px 10px',
        background: active ? 'var(--rail-active-bg)' : hov ? 'var(--rail-hover-bg)' : 'transparent',
        color: active ? 'var(--rail-text)' : hov ? 'var(--rail-text)' : 'var(--rail-text-muted)',
        fontSize: 13,
        transition: 'background .1s, color .1s',
        userSelect: 'none',
      }}
    >
      <span
        style={{
          width: 4,
          height: 4,
          borderRadius: '50%',
          background: 'currentColor',
          flexShrink: 0,
          opacity: active ? 0.8 : 0.3,
        }}
      />
      {label}
    </Link>
  );
}
