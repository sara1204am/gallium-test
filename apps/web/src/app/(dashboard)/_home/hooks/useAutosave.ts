'use client';

// A tiny save-status state machine, decoupled from any particular persistence
// call. `run(promiseFactory)` flips to `saving`, awaits the factory, then flips
// to `saved` (auto-reverting to `idle` after ~1800ms) or `failed`. Used by the
// dashboard autosave (useDashboard) to drive the "Saving… / Saved" indicator.
// No external dependencies.

import { useCallback, useEffect, useRef, useState } from 'react';

export type AutosaveState = 'idle' | 'saving' | 'saved' | 'failed';

/** How long the `saved` state lingers before reverting to `idle`. */
const SAVED_LINGER_MS = 1_800;

export interface UseAutosaveReturn {
  state: AutosaveState;
  /** Run a save: sets `saving`, then `saved` (auto-reverts) or `failed`. */
  run: (promiseFactory: () => Promise<unknown>) => Promise<void>;
}

export function useAutosave(): UseAutosaveReturn {
  const [state, setState] = useState<AutosaveState>('idle');
  const revertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guards against state updates after unmount.
  const mounted = useRef(true);

  const clearRevert = useCallback(() => {
    if (revertTimer.current !== null) {
      clearTimeout(revertTimer.current);
      revertTimer.current = null;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearRevert();
    };
  }, [clearRevert]);

  const run = useCallback(
    async (promiseFactory: () => Promise<unknown>) => {
      clearRevert();
      setState('saving');
      try {
        await promiseFactory();
        if (!mounted.current) return;
        setState('saved');
        revertTimer.current = setTimeout(() => {
          if (mounted.current) setState('idle');
          revertTimer.current = null;
        }, SAVED_LINGER_MS);
      } catch {
        if (mounted.current) setState('failed');
      }
    },
    [clearRevert],
  );

  return { state, run };
}
