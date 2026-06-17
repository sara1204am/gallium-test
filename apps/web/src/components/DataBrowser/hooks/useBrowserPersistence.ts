'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AutoRefresh, FilterGroup, RowDensity } from '../types';

// Per-table config persistence (localStorage). Enabled by default; a settings
// toggle turns it off. Persists column layout, sort, advanced filters, scroll
// mode, density, page size, and display toggles so they survive refresh / re-entry.

export interface PersistedColumn {
  key: string;
  hidden?: boolean;
  pinned?: 'left' | false;
  width?: number | string;
}

export interface BrowserPrefs {
  columns?: PersistedColumn[];
  sort?: { field: string; dir: 'asc' | 'desc' };
  filterGroups?: FilterGroup[];
  colFilters?: Record<string, unknown>;
  scrollMode?: 'paginate' | 'infinite';
  density?: RowDensity;
  pageSize?: number;
  summaryRowVisible?: boolean;
  selectionMode?: boolean;
  autoRefresh?: AutoRefresh;
  columnFiltersEnabled?: boolean;
}

const prefsKey = (moduleId: string) => `ga10_db_prefs_${moduleId}`;
const enabledKey = (moduleId: string) => `ga10_db_persist_${moduleId}`;

function readEnabled(moduleId: string): boolean {
  try {
    // Default ON: only an explicit "0" disables persistence.
    return localStorage.getItem(enabledKey(moduleId)) !== '0';
  } catch {
    return true;
  }
}

function readPrefs(moduleId: string): BrowserPrefs | null {
  try {
    const raw = localStorage.getItem(prefsKey(moduleId));
    return raw ? (JSON.parse(raw) as BrowserPrefs) : null;
  } catch {
    return null;
  }
}

export interface UseBrowserPersistenceArgs {
  moduleId: string;
  /** Current serializable snapshot of the browser's prefs. */
  snapshot: BrowserPrefs;
  /** Apply a persisted snapshot to the live state (called once on mount). */
  restore: (prefs: BrowserPrefs) => void;
}

export interface BrowserPersistenceApi {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  /** Clear stored prefs (does not reset the live UI; caller may reload). */
  reset: () => void;
  /** True once the mount-time restore pass has run. */
  hydrated: boolean;
}

export function useBrowserPersistence({
  moduleId,
  snapshot,
  restore,
}: UseBrowserPersistenceArgs): BrowserPersistenceApi {
  const [enabled, setEnabledState] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mount: read the enabled flag and, if on, restore the saved prefs once.
  useEffect(() => {
    const on = readEnabled(moduleId);
    setEnabledState(on);
    if (on) {
      const prefs = readPrefs(moduleId);
      if (prefs) restoreRef.current(prefs);
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleId]);

  // Persist (debounced) whenever the snapshot changes, once hydrated + enabled.
  useEffect(() => {
    if (!hydrated || !enabled) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem(prefsKey(moduleId), JSON.stringify(snapshot));
      } catch {
        // quota exceeded — ignore
      }
    }, 400);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [moduleId, snapshot, hydrated, enabled]);

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      try {
        localStorage.setItem(enabledKey(moduleId), next ? '1' : '0');
        if (!next) localStorage.removeItem(prefsKey(moduleId));
      } catch {
        // ignore
      }
    },
    [moduleId],
  );

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(prefsKey(moduleId));
    } catch {
      // ignore
    }
  }, [moduleId]);

  return { enabled, setEnabled, reset, hydrated };
}
