'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { getRelatedItems, type LibraryItem } from '@/lib/api/library';

const TYPE_ICONS: Record<string, string> = {
  document: 'pi-file',
  link: 'pi-link',
  video: 'pi-video',
  image: 'pi-image',
  audio: 'pi-volume-up',
  embed: 'pi-box',
};

const TYPE_COLORS: Record<string, string> = {
  document: 'text-blue-500 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-400',
  link: 'text-purple-500 bg-purple-50 dark:bg-purple-900/30 dark:text-purple-400',
  video: 'text-pink-500 bg-pink-50 dark:bg-pink-900/30 dark:text-pink-400',
  image: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400',
  audio: 'text-amber-500 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400',
  embed: 'text-gray-500 bg-gray-50 dark:bg-gray-800 dark:text-gray-400',
};

export function LibraryRelatedItems({ item }: { item: LibraryItem }) {
  const { data, isLoading } = useQuery({
    queryKey: ['library', item.id, 'related'],
    queryFn: () => getRelatedItems(item.id),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[1, 2].map(i => (
          <div key={i} className="animate-pulse flex items-center gap-3 p-3 border border-[var(--lib-border)] rounded-[var(--lib-radius-xl)]">
            <div className="w-10 h-10 bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-md)] shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3 bg-[var(--lib-surface-2)] rounded w-3/4" />
              <div className="h-2 bg-[var(--lib-surface-2)] rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const items = data?.items || [];
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center text-[var(--lib-fg-muted)] bg-[var(--lib-surface-2)] rounded-[var(--lib-radius-xl)] border border-dashed border-[var(--lib-border)]">
        <i className="pi pi-compass text-2xl mb-2 text-[var(--lib-fg-subtle)]" />
        <p className="text-sm font-medium">No related items found</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {items.map((relatedItem: LibraryItem) => {
        const iconClass = TYPE_ICONS[relatedItem.type] ?? 'pi-file';
        const colorClass = TYPE_COLORS[relatedItem.type] ?? TYPE_COLORS.document;
        
        return (
          <Link
            key={relatedItem.id}
            href={`/library/${relatedItem.id}`}
            className="group flex items-center gap-3 p-3 bg-[var(--lib-surface)] hover:bg-[var(--lib-surface-2)] border border-[var(--lib-border)] hover:border-[var(--lib-accent-border)] rounded-[var(--lib-radius-xl)] transition-all shadow-[var(--lib-shadow)]"
          >
            <div className={`w-10 h-10 rounded-[var(--lib-radius-md)] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${colorClass}`}>
              <i className={`pi ${iconClass}`} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--lib-fg)] truncate group-hover:text-[var(--lib-accent)] transition-colors">
                {relatedItem.name}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--lib-fg-subtle)]">
                  {relatedItem.type}
                </span>
                {relatedItem.categoryCt && (
                  <>
                    <span className="w-1 h-1 rounded-full bg-[var(--lib-border)]" />
                    <span className="text-xs text-[var(--lib-fg-muted)] truncate">
                      {relatedItem.categoryCt}
                    </span>
                  </>
                )}
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
