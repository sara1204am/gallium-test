'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface TweaksValues {
  accent: string;
  density: 'comfortable' | 'compact';
  defaultView: 'table' | 'tree';
  collapsed: boolean;
}

const DEFAULTS: TweaksValues = {
  accent: '#5b5ef4',
  density: 'comfortable',
  defaultView: 'table',
  collapsed: false,
};

interface TweaksStore {
  values: TweaksValues;
  set: (patch: Partial<TweaksValues>) => void;
  reset: () => void;
}

export const useTweaksStore = create<TweaksStore>()(
  persist(
    (set) => ({
      values: DEFAULTS,
      set: (patch) =>
        set((s) => ({ values: { ...s.values, ...patch } })),
      reset: () => set({ values: DEFAULTS }),
    }),
    { name: 'tm-tweaks-v2' },
  ),
);
