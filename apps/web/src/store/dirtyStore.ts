'use client';

// UX-001 — dirty store.
//
// The global unsaved-changes registry. Every mounted surface that holds
// uncommitted edits (forms, inline editors, wizard shells) registers itself
// here under a stable key via `useTrackDirty`. The `StaleSyncGuard` reads this
// registry before forcing a re-sync: if any surface still has unsaved changes
// it defers the disruptive reload so the user never loses local edits.
import { create } from 'zustand';

export interface DirtyState {
  /** Stable keys of the surfaces that currently hold unsaved changes. */
  dirtyKeys: Set<string>;
  /** Add the key when dirty, remove it otherwise. Always emits a new Set. */
  setDirty: (key: string, isDirty: boolean) => void;
  /** Drop a key outright (e.g. on unmount), regardless of its dirty state. */
  clearDirty: (key: string) => void;
}

export const useDirtyStore = create<DirtyState>((set) => ({
  dirtyKeys: new Set<string>(),
  setDirty: (key, isDirty) =>
    set((state) => {
      const next = new Set(state.dirtyKeys);
      if (isDirty) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return { dirtyKeys: next };
    }),
  clearDirty: (key) =>
    set((state) => {
      const next = new Set(state.dirtyKeys);
      next.delete(key);
      return { dirtyKeys: next };
    }),
}));

/** True when any registered surface currently has unsaved changes. */
export const useHasUnsavedChanges = (): boolean =>
  useDirtyStore((s) => s.dirtyKeys.size > 0);
