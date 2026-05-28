'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRecentlyEdited } from '../../_hooks/useRecentlyEdited';
import { Icon, KeyPathDisplay, StatusTag } from '../ui';
import type { StatusTagValue } from '../ui';

export interface RecentlyEditedProps {
  onEdit?: (id: string) => void;
}

export function RecentlyEdited({ onEdit }: RecentlyEditedProps) {
  const [open, setOpen] = useState(false);
  const items = useRecentlyEdited((s) => s.items);
  const t = useTranslations('translationManager.recentlyEdited');

  if (items.length === 0) return null;

  return (
    <div style={{ background: '#fafbfd', borderBottom: '1px solid var(--tm-border)', padding: '0 20px' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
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
          fontFamily: 'var(--tm-font)',
        }}
      >
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={12} color="currentColor" />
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
        <div style={{ display: 'flex', gap: 8, paddingBottom: 10, flexWrap: 'wrap' }}>
          {items.map((k) => (
            <button
              type="button"
              key={k.id}
              onClick={() => onEdit?.(k.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid var(--tm-border)',
                background: '#fff',
                cursor: 'pointer',
                fontFamily: 'var(--tm-font)',
              }}
            >
              <KeyPathDisplay keyPath={k.keyPath} />
              <StatusTag status={k.status as StatusTagValue} small />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
