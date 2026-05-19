import { useCallback, useEffect, useState } from 'react';

export interface RecentItem {
  href: string;
  label: string;
  module: string;
  visitedAt: number;
}

const KEY = 'ga10-recent-items';
const MAX = 10;

function readItems(): RecentItem[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

function writeItems(items: RecentItem[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX)));
  } catch {}
}

export function trackRecentItem(item: Omit<RecentItem, 'visitedAt'>): void {
  const existing = readItems().filter((i) => i.href !== item.href);
  writeItems([{ ...item, visitedAt: Date.now() }, ...existing]);
  window.dispatchEvent(new Event('ga10:recent-updated'));
}

export function useRecentItems() {
  const [items, setItems] = useState<RecentItem[]>([]);

  const refresh = useCallback(() => setItems(readItems()), []);

  useEffect(() => {
    refresh();
    window.addEventListener('ga10:recent-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('ga10:recent-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [refresh]);

  const clear = useCallback(() => {
    writeItems([]);
    setItems([]);
  }, []);

  return { items, clear };
}
