'use client';

import Link from 'next/link';
import { useRecentItems } from '@/hooks/useRecentItems';

interface RecentItemsProps {
  emptyMessage?: string;
  clearLabel?: string;
  itemsLabel?: (count: number) => string;
}

const MODULE_ICONS: Record<string, string> = {
  beneficiary: 'pi pi-users',
  office: 'pi pi-building',
  user: 'pi pi-key',
  alert: 'pi pi-bell',
  consent: 'pi pi-check-circle',
  catalog: 'pi pi-tag',
  library: 'pi pi-book',
  dms: 'pi pi-folder-open',
  report: 'pi pi-chart-bar',
  address: 'pi pi-address-book',
};

export function RecentItems({
  emptyMessage = 'No recent items yet.',
  clearLabel = 'Clear all',
  itemsLabel,
}: RecentItemsProps) {
  const { items, clear } = useRecentItems();

  if (items.length === 0) {
    return (
      <div className="py-4 text-center">
        <i className="pi pi-history text-2xl text-gray-300 mb-2 block" />
        <p className="text-sm text-gray-500">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        {itemsLabel && (
          <span className="text-xs text-gray-400">{itemsLabel(items.length)}</span>
        )}
        <button
          type="button"
          onClick={clear}
          className="text-xs text-gray-400 hover:text-gray-600 transition-colors ml-auto"
        >
          {clearLabel}
        </button>
      </div>
      <ul className="divide-y divide-gray-100">
        {items.slice(0, 5).map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="flex items-center gap-3 px-1 py-2.5 text-sm text-gray-700 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors no-underline group"
            >
              <i className={`${MODULE_ICONS[item.module] ?? 'pi pi-link'} text-base text-gray-400 group-hover:text-blue-500`} />
              <span className="flex-1 truncate">{item.label}</span>
              <span className="text-xs text-gray-400 capitalize shrink-0">{item.module}</span>
              <i className="pi pi-chevron-right text-xs text-gray-300 group-hover:text-blue-400" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
