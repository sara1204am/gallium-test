import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Shared collapse state for the bottom-right floating tool dock (bug-reporter +
// AI assistant + support FABs). One toggle minimizes/expands all of them so they
// don't cover full-width content (e.g. the report designer). Persisted so the
// user's choice survives reloads.
interface FabDockState {
  collapsed: boolean;
  toggle: () => void;
}

export const useFabDockStore = create<FabDockState>()(
  persist(
    (set) => ({
      collapsed: false,
      toggle: () => set((s) => ({ collapsed: !s.collapsed })),
    }),
    { name: 'ga10-fab-dock' },
  ),
);
