'use client';

import { useEffect, useState } from 'react';

export interface ResolvedView {
  id: string;
  name: string;
  filters: Record<string, unknown>;
  sort?: { field: string; dir: 'asc' | 'desc' };
  hiddenColumns: string[];
  isLocked: boolean;
}

export interface UseSystemViewsResult {
  systemView: ResolvedView | null;
  loading: boolean;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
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

function mapRow(row: Record<string, unknown>): ResolvedView {
  return {
    id: row.id as string,
    name: row.name as string,
    filters: (row.filters ?? {}) as Record<string, unknown>,
    sort: row.sort as ResolvedView['sort'],
    hiddenColumns: (row.hiddenColumns ?? []) as string[],
    isLocked: Boolean(row.isLocked),
  };
}

/**
 * Spec B SV3 (client) — resolves the system-defined browser view for a module
 * and role. Returns null when no system view applies (404 / empty body).
 */
export function useSystemViews(moduleId: string, role: string | null): UseSystemViewsResult {
  const [systemView, setSystemView] = useState<ResolvedView | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const params = new URLSearchParams({ moduleId });
    if (role) params.set('role', role);

    void apiFetch(`/api/system-browser-views?${params.toString()}`)
      .then((row) => {
        if (cancelled) return;
        if (!row || typeof row !== 'object') {
          setSystemView(null);
        } else {
          setSystemView(mapRow(row as Record<string, unknown>));
        }
      })
      .catch(() => {
        if (!cancelled) setSystemView(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [moduleId, role]);

  return { systemView, loading };
}
