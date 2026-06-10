'use client';

// Manages ONE active dashboard's editable state (name / config / layout) in
// local React state, seeded from the `['dashboards']` list cache (or a
// `getDashboard` fetch as a fallback), and persists changes through a DEBOUNCED
// autosave (~650ms after the last edit) that PATCHes the dashboard. The
// `saveState` indicator is driven by useAutosave. The collection-level CRUD
// (create/delete/duplicate/reorder) lives in useDashboards.ts.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getDashboard,
  patchDashboard,
  type DashboardConfig,
  type DashboardDTO,
  type DashboardLayout,
  type PatchDashboardInput,
} from '@/lib/api/dashboard';
import { dashboardKeys } from './useDashboards';
import { useAutosave, type AutosaveState } from './useAutosave';

/** Debounce window before an edit is flushed to the autosave PATCH. */
const AUTOSAVE_DEBOUNCE_MS = 650;

export interface UseDashboardReturn {
  /** The active dashboard, or `undefined` until it has been seeded. */
  dashboard: DashboardDTO | undefined;
  /** Replace the widget layout (order + per-widget config/size). */
  setLayout: (layout: DashboardLayout) => void;
  /** Replace the dashboard-level config (columns, density, …). */
  setConfig: (config: DashboardConfig) => void;
  /** Rename the dashboard (and optionally change its icon). */
  rename: (name: string, icon?: string) => void;
  /** The autosave status machine state ('idle' | 'saving' | 'saved' | 'failed'). */
  saveState: AutosaveState;
}

export function useDashboard(activeId: string | undefined): UseDashboardReturn {
  const qc = useQueryClient();
  const { state: saveState, run } = useAutosave();

  const [dashboard, setDashboard] = useState<DashboardDTO | undefined>(undefined);

  // Pending PATCH payload accumulated across rapid edits, flushed on debounce.
  const pendingPatch = useRef<PatchDashboardInput>({});
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Mirror of the active id so async seeders can detect a stale resolve.
  const activeIdRef = useRef<string | undefined>(activeId);
  activeIdRef.current = activeId;

  const clearDebounce = useCallback(() => {
    if (debounceTimer.current !== null) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
  }, []);

  // ─── Seed on mount / active change ────────────────────────────────────────
  // Prefer the list cache (avoids a round-trip); fall back to getDashboard.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-seed is keyed on activeId by design; qc + clearDebounce are ref-stable and including them would re-seed (clobbering local edits) on unrelated renders.
  useEffect(() => {
    clearDebounce();
    pendingPatch.current = {};

    if (!activeId) {
      setDashboard(undefined);
      return;
    }

    const cachedList = qc.getQueryData<DashboardDTO[]>(dashboardKeys.list());
    const fromList = cachedList?.find((d) => d.id === activeId);
    const cachedDetail = qc.getQueryData<DashboardDTO>(dashboardKeys.detail(activeId));
    const seed = fromList ?? cachedDetail;

    if (seed) {
      setDashboard(seed);
      return;
    }

    let cancelled = false;
    setDashboard(undefined);
    void getDashboard(activeId)
      .then((dto) => {
        if (cancelled || activeIdRef.current !== activeId) return;
        qc.setQueryData(dashboardKeys.detail(activeId), dto);
        setDashboard(dto);
      })
      .catch(() => {
        /* surfaced via the list query / page error boundary */
      });

    return () => {
      cancelled = true;
    };
  }, [activeId]);

  // ─── Debounced flush ──────────────────────────────────────────────────────
  const scheduleSave = useCallback(
    (id: string) => {
      clearDebounce();
      debounceTimer.current = setTimeout(() => {
        debounceTimer.current = null;
        const patch = pendingPatch.current;
        pendingPatch.current = {};
        if (Object.keys(patch).length === 0) return;
        void run(async () => {
          const updated = await patchDashboard(id, patch);
          // Keep both caches coherent with the server's canonical row.
          qc.setQueryData(dashboardKeys.detail(id), updated);
          const list = qc.getQueryData<DashboardDTO[]>(dashboardKeys.list());
          if (list) {
            qc.setQueryData(
              dashboardKeys.list(),
              list.map((d) => (d.id === id ? updated : d)),
            );
          }
        });
      }, AUTOSAVE_DEBOUNCE_MS);
    },
    [clearDebounce, qc, run],
  );

  // Apply a local edit + queue the corresponding patch field for autosave.
  const applyEdit = useCallback(
    (patch: PatchDashboardInput, mutate: (prev: DashboardDTO) => DashboardDTO) => {
      setDashboard((prev) => (prev ? mutate(prev) : prev));
      const id = activeIdRef.current;
      if (!id) return;
      pendingPatch.current = { ...pendingPatch.current, ...patch };
      scheduleSave(id);
    },
    [scheduleSave],
  );

  const setLayout = useCallback(
    (layout: DashboardLayout) => {
      applyEdit({ layout }, (prev) => ({ ...prev, layout }));
    },
    [applyEdit],
  );

  const setConfig = useCallback(
    (config: DashboardConfig) => {
      applyEdit({ config }, (prev) => ({ ...prev, config }));
    },
    [applyEdit],
  );

  const rename = useCallback(
    (name: string, icon?: string) => {
      const patch: PatchDashboardInput = icon === undefined ? { name } : { name, icon };
      applyEdit(patch, (prev) => ({ ...prev, name, ...(icon === undefined ? {} : { icon }) }));
    },
    [applyEdit],
  );

  // Flush any pending debounce on unmount so a trailing edit is not lost.
  useEffect(() => {
    return () => {
      if (debounceTimer.current !== null) {
        clearTimeout(debounceTimer.current);
        debounceTimer.current = null;
        const id = activeIdRef.current;
        const patch = pendingPatch.current;
        if (id && Object.keys(patch).length > 0) {
          void patchDashboard(id, patch).catch(() => {
            /* best-effort trailing save */
          });
        }
      }
    };
  }, []);

  return useMemo(
    () => ({ dashboard, setLayout, setConfig, rename, saveState }),
    [dashboard, setLayout, setConfig, rename, saveState],
  );
}
