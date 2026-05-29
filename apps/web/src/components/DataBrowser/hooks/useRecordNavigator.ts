'use client';

import { useEffect } from 'react';

export interface RecordNavigatorState {
  moduleId: string;
  ids: string[];
  updatedAt: number;
}

function storageKey(moduleId: string) {
  return `ga10_record_nav_${moduleId}`;
}

export function useRecordNavigator(moduleId: string, ids: string[], enabled = true) {
  useEffect(() => {
    if (!enabled || ids.length === 0) return;
    try {
      const state: RecordNavigatorState = { moduleId, ids, updatedAt: Date.now() };
      sessionStorage.setItem(storageKey(moduleId), JSON.stringify(state));
    } catch {
      // Navigation continuity is best-effort; the browser remains fully usable.
    }
  }, [enabled, ids, moduleId]);
}

export function readRecordNavigator(moduleId: string, currentId: string) {
  try {
    const raw = sessionStorage.getItem(storageKey(moduleId));
    if (!raw) return { previousId: null, nextId: null };
    const state = JSON.parse(raw) as RecordNavigatorState;
    const index = state.ids.indexOf(currentId);
    if (index < 0) return { previousId: null, nextId: null };
    return {
      previousId: state.ids[index - 1] ?? null,
      nextId: state.ids[index + 1] ?? null,
    };
  } catch {
    return { previousId: null, nextId: null };
  }
}
