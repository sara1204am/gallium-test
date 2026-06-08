'use client';

import { create } from 'zustand';

/**
 * In-memory recently-edited keys — max 8, FIFO. NOT persisted between
 * sessions per requisitos §3.3 (workspace memory, not browser memory).
 */
export interface RecentItem {
  id: string;
  keyPath: string;
  status: string;
}

interface RecentStore {
  items: RecentItem[];
  push: (item: RecentItem) => void;
  clear: () => void;
}

export const useRecentlyEdited = create<RecentStore>((set) => ({
  items: [],
  push: (item) =>
    set((s) => {
      const without = s.items.filter((x) => x.id !== item.id);
      return { items: [item, ...without].slice(0, 8) };
    }),
  clear: () => set({ items: [] }),
}));
