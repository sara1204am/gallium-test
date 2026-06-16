'use client';

// `useTrackDirty` — feeds the global unsaved-changes registry (`dirtyStore`).
//
// Forms and editor shells call this with their current dirty flag so the
// registry always knows whether ANY mounted surface has unsaved edits. It pairs
// with `useUnsavedChangesGuard` (which blocks navigation) but serves a different
// consumer: the sync-staleness guard reads the registry to decide whether it is
// safe to force a disruptive re-sync without clobbering local edits.
//
// The key is derived from React's `useId()`, so each mounted surface gets a
// stable, collision-free registry entry that is always released on unmount.
import { useEffect, useId } from 'react';

import { useDirtyStore } from '@/store/dirtyStore';

export function useTrackDirty(isDirty: boolean): void {
  const id = useId();

  useEffect(() => {
    useDirtyStore.getState().setDirty(id, isDirty);
  }, [id, isDirty]);

  useEffect(() => {
    return () => {
      useDirtyStore.getState().clearDirty(id);
    };
  }, [id]);
}
