'use client';

// NameCell — type icon + name (bold, truncated) + description (muted, truncated)
// + a "NEW" badge for recently added items + a filled-star indicator when favorited.
// Mirrors the `nameBody` template in tmp/library/library-table.jsx.

import { useTranslations } from 'next-intl';
import type { LibraryItem } from '@/lib/api/library';
import { TYPE_META } from '@/lib/library-constants';
import { isNewResource } from '@/lib/resource-utils';
import { Icon, type IconName } from '@/components/library/ui/Icon';

export interface NameCellProps {
  item: LibraryItem;
}

export function NameCell({ item }: NameCellProps) {
  const t = useTranslations('dashboardPages');
  const meta = TYPE_META[item.type];
  const isNew = isNewResource(item.createdAt);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: 'var(--lib-radius-md)',
          background: meta.bg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon name={meta.icon as IconName} size={14} color={meta.color} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 1 }}>
          <span
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--lib-fg)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: 220,
              display: 'block',
            }}
          >
            {item.name}
          </span>
          {isNew && (
            <span
              style={{
                fontSize: 9,
                fontWeight: 800,
                background: 'var(--lib-accent)',
                color: '#fff',
                padding: '1px 5px',
                borderRadius: 'var(--lib-radius-xs)',
                textTransform: 'uppercase',
                flexShrink: 0,
              }}
            >
              {t('library.badges.new')}
            </span>
          )}
          {item.favorited && (
            <Icon
              name="starFill"
              size={11}
              color="#eab308"
              style={{ flexShrink: 0 }}
            />
          )}
        </div>
        {item.description && (
          <span
            style={{
              fontSize: 11,
              color: 'var(--lib-fg-muted)',
              display: 'block',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: 250,
            }}
          >
            {item.description}
          </span>
        )}
      </div>
    </div>
  );
}
