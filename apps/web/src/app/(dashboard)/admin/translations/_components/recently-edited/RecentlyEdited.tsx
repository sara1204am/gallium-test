'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRecentlyEdited } from '../../_hooks/useRecentlyEdited';
import { Icon } from '../ui';

export interface RecentlyEditedProps {
  onEdit?: (id: string) => void;
}

/**
 * Recently-edited strip — styled to the prototype `RecentlyEdited`
 * (translations_editor_v2/app/root.jsx lines 50-65): a "Recently edited"
 * eyebrow with a history icon followed by clickable mono chips of each key's
 * leaf segment. The collapse toggle + count badge are preserved behaviour.
 */
export function RecentlyEdited({ onEdit }: RecentlyEditedProps) {
  const [open, setOpen] = useState(false);
  const items = useRecentlyEdited((s) => s.items);
  const t = useTranslations('translationManager.recentlyEdited');

  if (items.length === 0) return null;

  return (
    <div
      style={{
        background: 'var(--tm-surface-2)',
        borderBottom: '1px solid var(--tm-border)',
        padding: '0 20px',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '8px 0',
          border: 'none',
          background: 'none',
          cursor: 'pointer',
          color: 'var(--tm-text-3)',
          fontSize: 12,
          fontWeight: 600,
          fontFamily: 'var(--tm-font)',
        }}
      >
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={12} color="currentColor" />
        <Icon name="clock" size={14} color="currentColor" />
        <span>{t('title')}</span>
        <span
          style={{
            background: 'var(--tm-border)',
            color: 'var(--tm-text-3)',
            fontSize: 10,
            fontWeight: 600,
            padding: '1px 5px',
            borderRadius: 99,
          }}
        >
          {items.length}
        </span>
      </button>
      {open && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            paddingBottom: 10,
            flexWrap: 'wrap',
          }}
        >
          {items.map((k) => {
            const segments = k.keyPath.split('.');
            const leaf = segments[segments.length - 1] ?? k.keyPath;
            return (
              <button
                type="button"
                key={k.id}
                onClick={() => onEdit?.(k.id)}
                title={k.keyPath}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 9px',
                  borderRadius: 7,
                  border: '1px solid var(--tm-border)',
                  background: 'var(--tm-surface-2)',
                  color: 'var(--tm-text-2)',
                  fontFamily: 'var(--tm-mono)',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {leaf}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
