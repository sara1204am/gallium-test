import { useCallback, useEffect, useState } from 'react';

export interface RecentItem {
  href: string;
  label: string;
  module: string;
  visitedAt: number;
}

const KEY = 'ga10-recent-items';
const FREQ_KEY = 'ga10-recent-freq';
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

function readFreq(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FREQ_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function writeFreq(freq: Record<string, number>): void {
  try {
    localStorage.setItem(FREQ_KEY, JSON.stringify(freq));
  } catch {}
}

export function trackRecentItem(item: Omit<RecentItem, 'visitedAt'>): void {
  const existing = readItems().filter((i) => i.href !== item.href);
  writeItems([{ ...item, visitedAt: Date.now() }, ...existing]);

  const freq = readFreq();
  freq[item.href] = (freq[item.href] ?? 0) + 1;
  writeFreq(freq);

  window.dispatchEvent(new Event('ga10:recent-updated'));
}

export function removeRecentItem(href: string): void {
  const existing = readItems().filter((i) => i.href !== href);
  writeItems(existing);
  window.dispatchEvent(new Event('ga10:recent-updated'));
}

export function useRecentItems() {
  const [items, setItems] = useState<RecentItem[]>([]);
  const [freq, setFreq] = useState<Record<string, number>>({});

  const refresh = useCallback(() => {
    setItems(readItems());
    setFreq(readFreq());
  }, []);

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
    writeFreq({});
    setItems([]);
    setFreq({});
  }, []);

  const remove = useCallback((href: string) => {
    removeRecentItem(href);
  }, []);

  return { items, freq, clear, remove };
}
