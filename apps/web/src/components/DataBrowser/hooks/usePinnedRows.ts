'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_PINS = 50;

export interface UsePinnedRowsResult {
  pinnedIds: string[];
  isPinned: (id: string) => boolean;
  pin: (rowId: string) => void;
  unpin: (rowId: string) => void;
  move: (rowId: string, dir: -1 | 1) => void;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function apiFetch(path: string, init?: RequestInit): Promise<unknown | null> {
  const csrf = readCookie('zn45_csrf');
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
    },
    ...init,
  });
  if (!res.ok) return null;
  return res.json() as Promise<unknown>;
}

/**
 * Spec B FN2 — manages the user's pinned rows for a module. Mutations apply
 * optimistically and roll back if the server rejects. A soft cap of 50 pins is
 * enforced (additional pins are ignored).
 */
export function usePinnedRows(moduleId: string): UsePinnedRowsResult {
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  // Mirror of the latest pins so mutation handlers can synchronously decide
  // whether to apply + which network call to make, without depending on the
  // timing of React's functional-update closures.
  const pinnedRef = useRef<string[]>([]);
  pinnedRef.current = pinnedIds;

  const apply = useCallback((next: string[]) => {
    pinnedRef.current = next;
    setPinnedIds(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiFetch(`/api/pinned-rows?moduleId=${encodeURIComponent(moduleId)}`)
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return;
        const ordered = (rows as Array<Record<string, unknown>>)
          .slice()
          .sort((a, b) => (a.position as number) - (b.position as number))
          .map((r) => r.rowId as string);
        apply(ordered);
      })
      .catch(() => {
        // Pins unavailable — leave the list empty.
      });
    return () => {
      cancelled = true;
    };
  }, [moduleId, apply]);

  const isPinned = useCallback((id: string) => pinnedIds.includes(id), [pinnedIds]);

  const pin = useCallback(
    (rowId: string) => {
      const prev = pinnedRef.current;
      // Soft cap + dedupe: ignore the pin entirely.
      if (prev.includes(rowId) || prev.length >= MAX_PINS) return;
      apply([...prev, rowId]);
      void apiFetch('/api/pinned-rows', {
        method: 'POST',
        body: JSON.stringify({ moduleId, rowId }),
      }).then((res) => {
        if (res === null) apply(pinnedRef.current.filter((id) => id !== rowId));
      });
    },
    [moduleId, apply],
  );

  const unpin = useCallback(
    (rowId: string) => {
      const prev = pinnedRef.current;
      if (!prev.includes(rowId)) return;
      apply(prev.filter((id) => id !== rowId));
      void apiFetch('/api/pinned-rows', {
        method: 'DELETE',
        body: JSON.stringify({ moduleId, rowId }),
      }).then((res) => {
        if (res === null) apply(prev);
      });
    },
    [moduleId, apply],
  );

  const move = useCallback(
    (rowId: string, dir: -1 | 1) => {
      const prev = pinnedRef.current;
      const idx = prev.indexOf(rowId);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return;
      const next = prev.slice();
      const a = next[idx];
      const b = next[target];
      if (a === undefined || b === undefined) return;
      next[idx] = b;
      next[target] = a;
      apply(next);
      void apiFetch('/api/pinned-rows', {
        method: 'PATCH',
        body: JSON.stringify({ moduleId, orderedRowIds: next }),
      }).then((res) => {
        if (res === null) apply(prev);
      });
    },
    [moduleId, apply],
  );

  return { pinnedIds, isPinned, pin, unpin, move };
}
