'use client';

import { useTranslations } from 'next-intl';
import { useRecentlyEdited } from '../../_hooks/useRecentlyEdited';
import { Icon, Chip } from '../ui';

export interface RecentlyEditedProps {
  onEdit?: (id: string) => void;
}

/**
 * Recently-edited strip — styled to the prototype `RecentlyEdited`
 * (translations_editor_v2/app/root.jsx lines 50-65): a "Recently edited"
 * eyebrow with a history icon followed by clickable mono chips of each key's
 * leaf segment. Always visible, no collapse toggle. Max 7 chips.
 */
export function RecentlyEdited({ onEdit }: RecentlyEditedProps) {
  const items = useRecentlyEdited((s) => s.items);
  const t = useTranslations('translationManager.recentlyEdited');

  if (items.length === 0) return null;

  const MAX_SHOWN = 7;
  const visible = items.slice(0, MAX_SHOWN);

  return (
    <div
      style={{
        background: 'var(--tm-surface-2)',
        borderBottom: '1px solid var(--tm-border)',
        padding: '8px 20px 10px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--tm-text-3)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            whiteSpace: 'nowrap',
          }}
        >
          <Icon name="clock" size={14} color="currentColor" />
          {t('title')}
        </span>
        {visible.map((k) => {
          const segments = k.keyPath.split('.');
          const leaf = segments[segments.length - 1] ?? k.keyPath;
          return (
            <Chip
              key={k.id}
              mono
              onClick={() => onEdit?.(k.id)}
              title={k.keyPath}
              style={{ fontSize: 12 }}
            >
              {leaf}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}
