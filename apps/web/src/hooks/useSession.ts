'use client';

// useSession — minimal client-side auth-status hook (SYN-004).
//
// Reports whether the browser currently holds a valid session by probing
// `/api/auth/me`. The `<SyncWorkerProvider>` uses `status === 'authenticated'`
// to decide when to `start()` the sync engine, so it must NOT trigger the
// global 401 redirect (a logged-out visitor on /login should stay put). A plain
// `fetch` is used instead of the `me()` client so a 401 resolves to
// `unauthenticated` rather than redirecting.
import { useQuery } from '@tanstack/react-query';
import type { AuthUser } from '@/lib/api/auth';

export type SessionStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface UseSessionResult {
  status: SessionStatus;
  user: AuthUser | null;
}

async function probeSession(): Promise<AuthUser | null> {
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
    });
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) return null;
    const body = (await res.json()) as { user: AuthUser };
    return body.user ?? null;
  } catch {
    // Network failure (offline): treat as no usable session for engine start.
    return null;
  }
}

export function useSession(): UseSessionResult {
  const { data, isPending } = useQuery({
    queryKey: ['session', 'me'],
    queryFn: probeSession,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: true,
  });

  const status: SessionStatus = isPending ? 'loading' : data ? 'authenticated' : 'unauthenticated';
  return { status, user: data ?? null };
}
