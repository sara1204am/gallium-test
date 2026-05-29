// ResourceCard — single grid card per tmp/library/CLAUDE.md §8.4.
//
// Header band tinted by resource type with NEW badge + selection checkbox;
// body shows name + category + tags + date + format; a bottom hover overlay
// exposes star / delete actions. Selection is read from / written to the
// shared Zustand store (`selectedIds`, `toggleSelect`).
'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { LibraryItem } from '@/lib/api/library';
import { TYPE_META } from '@/lib/library-constants';
import { deriveFormat, isNewResource } from '@/lib/resource-utils';
import { formatDate } from '@/lib/format/datetime';
import { useLibraryStore } from '@/store/library';
import { Icon, type IconName } from '@/components/library/ui/Icon';
import { CategoryDot } from '@/components/library/cells/CategoryDot';
import { TagsRow } from '@/components/library/cells/TagsRow';
import { StarButton } from '@/components/library/cells/StarButton';
import { FormatBadge } from '@/components/library/cells/FormatBadge';

export interface ResourceCardProps {
  item: LibraryItem;
  onClick: () => void;
  onToggleStar: () => void;
  onDelete: () => void;
  onView: () => void;
}

export function ResourceCard({ item, onClick, onToggleStar, onDelete, onView }: ResourceCardProps) {
  const t = useTranslations('dashboardPages');
  const [hovered, setHovered] = useState(false);
  const selected = useLibraryStore((s) => s.selectedIds.has(item.id));
  const toggleSelect = useLibraryStore((s) => s.toggleSelect);

  const meta = TYPE_META[item.type];
  const isNew = isNewResource(item.createdAt);
  const format = deriveFormat(item.fileName, item.fileMime);

  return (
    // biome-ignore lint/a11y/useSemanticElements: the card holds nested action buttons, so it cannot be a <button>; keyboard activation is handled explicitly below
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={item.name}
      style={{
        background: 'var(--lib-surface)',
        border: `1px solid ${selected ? 'var(--lib-accent)' : 'var(--lib-border)'}`,
        borderRadius: 12,
        overflow: 'hidden',
        cursor: 'pointer',
        boxShadow: hovered ? '0 4px 16px rgba(0,0,0,.08)' : '0 1px 3px rgba(0,0,0,.04)',
        transform: hovered ? 'translateY(-2px)' : 'none',
        transition: 'box-shadow .15s, transform .15s, border-color .1s',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
    >
      {/* Header band — type color + icon, NEW badge, selection checkbox */}
      <div
        style={{
          height: 50,
          background: meta.bg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        <Icon name={meta.icon as IconName} size={20} color={meta.color} />
        {isNew ? (
          <span
            style={{
              position: 'absolute',
              top: 7,
              insetInlineStart: 8,
              fontSize: 9,
              fontWeight: 800,
              background: 'var(--lib-accent)',
              color: '#fff',
              padding: '1px 5px',
              borderRadius: 4,
              textTransform: 'uppercase',
            }}
          >
            {t('library.grid.new')}
          </span>
        ) : null}
        <span
          style={{ position: 'absolute', top: 7, insetInlineEnd: 8, opacity: hovered || selected ? 1 : 0, transition: 'opacity .15s' }}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={selected}
            onChange={() => toggleSelect(item.id)}
            aria-label={t('library.actions.select', { name: item.name })}
            style={{ accentColor: 'var(--lib-accent)', width: 14, height: 14, cursor: 'pointer' }}
          />
        </span>
      </div>

      {/* Body */}
      <div style={{ padding: '11px 13px 13px', flex: 1, display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4, marginBottom: 4 }}>
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--lib-fg)',
                flex: 1,
                lineHeight: 1.35,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {item.name}
            </span>
            {item.favorited ? (
              <Icon name="starFill" size={12} color="#eab308" style={{ flexShrink: 0, marginTop: 1 }} />
            ) : null}
          </div>
          <CategoryDot category={item.categoryCt} />
        </div>
        <TagsRow tags={item.tags} max={2} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 4 }}>
          <span style={{ fontSize: 11, color: 'var(--lib-fg-subtle)' }}>{formatDate(item.createdAt)}</span>
          <FormatBadge format={format} />
        </div>
      </div>

      {/* Hover overlay actions */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          insetInlineStart: 0,
          insetInlineEnd: 0,
          display: 'flex',
          gap: 4,
          padding: '7px 9px',
          background: 'linear-gradient(transparent, var(--lib-surface))',
          opacity: hovered ? 1 : 0,
          transition: 'opacity .15s',
          pointerEvents: hovered ? 'auto' : 'none',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onView}
          aria-label={t('library.actions.view')}
          style={{
            background: 'var(--lib-surface)',
            border: '1px solid var(--lib-border)',
            borderRadius: 6,
            padding: '4px 8px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            color: 'var(--lib-fg-muted)',
          }}
        >
          <Icon name="eye" size={12} color="var(--lib-fg-subtle)" />
        </button>
        <StarButton active={item.favorited} onClick={onToggleStar} label={t('library.actions.star')} />
        <button
          type="button"
          onClick={onDelete}
          aria-label={t('library.actions.delete')}
          style={{
            background: 'var(--lib-surface)',
            border: '1px solid var(--lib-border)',
            borderRadius: 6,
            padding: '4px 8px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <Icon name="trash" size={12} color="var(--lib-fg-subtle)" />
        </button>
      </div>
    </div>
  );
}
