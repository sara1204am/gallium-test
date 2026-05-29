// ResourceGrid — CSS-grid card view per tmp/library/CLAUDE.md §8.4.
//
// Renders a responsive grid of <ResourceCard>. Shows 8 skeleton cards while
// loading and an <EmptyState> when there are no results. Selection lives in
// the store and is handled inside each card.
'use client';

import { useTranslations } from 'next-intl';
import type { LibraryItem } from '@/lib/api/library';
import { Skeleton } from '@/components/library/ui/Skeleton';
import { EmptyState } from '@/components/library/ui/EmptyState';
import { ResourceCard } from '@/components/library/ResourceCard';

export interface ResourceGridProps {
  resources: LibraryItem[];
  loading: boolean;
  onRowClick: (item: LibraryItem) => void;
  onToggleStar: (item: LibraryItem) => void;
  onDelete: (item: LibraryItem) => void;
  onView: (item: LibraryItem) => void;
}

const GRID_STYLE = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
  gap: 14,
} as const;

export function ResourceGrid({ resources, loading, onRowClick, onToggleStar, onDelete, onView }: ResourceGridProps) {
  const t = useTranslations('dashboardPages');

  if (loading) {
    return (
      <div style={GRID_STYLE}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders, never reordered
            key={i}
            style={{
              background: 'var(--lib-surface)',
              border: '1px solid var(--lib-border)',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            <Skeleton height={50} radius={0} />
            <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Skeleton height={13} width="78%" />
              <Skeleton height={11} width="50%" />
              <Skeleton height={10} width="65%" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (resources.length === 0) {
    return <EmptyState icon="folder" title={t('library.empty.title')} description={t('library.empty.description')} />;
  }

  return (
    <div style={GRID_STYLE}>
      {resources.map((item) => (
        <ResourceCard
          key={item.id}
          item={item}
          onClick={() => onRowClick(item)}
          onToggleStar={() => onToggleStar(item)}
          onDelete={() => onDelete(item)}
          onView={() => onView(item)}
        />
      ))}
    </div>
  );
}
