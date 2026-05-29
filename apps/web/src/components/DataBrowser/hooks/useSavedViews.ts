'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SavedView } from '../types';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function lsKey(moduleId: string) {
  return `ga10_saved_views_${moduleId}`;
}

function lsLoad(moduleId: string): SavedView[] {
  try {
    const raw = localStorage.getItem(lsKey(moduleId));
    return raw ? (JSON.parse(raw) as SavedView[]) : [];
  } catch {
    return [];
  }
}

function lsSave(moduleId: string, views: SavedView[]) {
  try {
    localStorage.setItem(lsKey(moduleId), JSON.stringify(views));
  } catch {
    // quota exceeded — silently skip
  }
}

async function apiFetch(path: string, init?: RequestInit) {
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

export function useSavedViews(moduleId: string) {
  const [views, setViews] = useState<SavedView[]>([]);

  useEffect(() => {
    // Seed from localStorage immediately, then hydrate from DB
    setViews(lsLoad(moduleId));
    void apiFetch(`/api/browser-presets?moduleId=${encodeURIComponent(moduleId)}`)
      .then((rows) => {
        if (!Array.isArray(rows)) return;
        const dbViews: SavedView[] = (rows as Array<Record<string, unknown>>).map((r) => ({
          id: r.id as string,
          name: r.name as string,
          filters: (r.filters ?? {}) as Record<string, unknown>,
          sort: r.sort as SavedView['sort'],
          hiddenColumns: (r.hiddenColumns ?? []) as string[],
          createdAt: new Date(r.createdAt as string).getTime(),
        }));
        setViews(dbViews);
        lsSave(moduleId, dbViews);
      })
      .catch(() => {
        // DB unavailable — localStorage fallback already rendered
      });
  }, [moduleId]);

  const saveView = useCallback(
    (view: Omit<SavedView, 'id' | 'createdAt'>) => {
      const tempId = crypto.randomUUID();
      const next: SavedView = { ...view, id: tempId, createdAt: Date.now() };
      setViews((prev) => {
        const updated = [...prev, next];
        lsSave(moduleId, updated);
        return updated;
      });
      void apiFetch('/api/browser-presets', {
        method: 'POST',
        body: JSON.stringify({
          moduleId,
          name: view.name,
          filters: view.filters,
          sort: view.sort,
          hiddenColumns: view.hiddenColumns,
          isDefault: false,
        }),
      }).then((created) => {
        if (!created || typeof created !== 'object' || !('id' in created)) return;
        const c = created as { id: string; createdAt: string };
        setViews((prev) =>
          prev.map((v) =>
            v.id === tempId ? { ...v, id: c.id, createdAt: new Date(c.createdAt).getTime() } : v,
          ),
        );
      });
      return next;
    },
    [moduleId],
  );

  const deleteView = useCallback(
    (id: string) => {
      setViews((prev) => {
        const updated = prev.filter((v) => v.id !== id);
        lsSave(moduleId, updated);
        return updated;
      });
      void apiFetch('/api/browser-presets', {
        method: 'DELETE',
        body: JSON.stringify({ id }),
      });
    },
    [moduleId],
  );

  return { views, saveView, deleteView };
}
