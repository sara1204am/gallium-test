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
          <div key={i} className="animate-pulse flex items-center gap-3 p-3 border border-gray-100 dark:border-gray-800 rounded-xl">
            <div className="w-10 h-10 bg-gray-200 dark:bg-gray-800 rounded-lg shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3 bg-gray-200 dark:bg-gray-800 rounded w-3/4" />
              <div className="h-2 bg-gray-200 dark:bg-gray-800 rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const items = data?.items || [];
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
        <i className="pi pi-compass text-2xl mb-2 text-gray-400" />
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
            className="group flex items-center gap-3 p-3 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800 hover:border-indigo-300 dark:hover:border-indigo-700 rounded-xl transition-all shadow-sm hover:shadow"
          >
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${colorClass}`}>
              <i className={`pi ${iconClass}`} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                {relatedItem.name}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-gray-400 dark:text-gray-500">
                  {relatedItem.type}
                </span>
                {relatedItem.categoryCt && (
                  <>
                    <span className="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-700" />
                    <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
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
