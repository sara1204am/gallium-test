'use client';

import { QueryCache, QueryClient, QueryClientProvider, MutationCache } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '@/lib/api/client';
import { isPublicPage } from '@/lib/auth/public-pages';

// Redirect to login preserving the current path as ?next= so the login form
// can send the user back after a successful sign-in.
function redirectToLogin(loginPath: '/login' | '/portal/login' = '/login'): void {
  if (typeof window === 'undefined') return;
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.replace(`${loginPath}?next=${next}`);
}

// Called for every query / mutation error. We intercept 401 (session expired
// mid-flight) and perform a hard redirect so the middleware's ?next= mechanism
// kicks in and the user is returned to the right page after re-login.
// 403 errors (permission denied) are left to the individual page/component to
// surface — the user IS authenticated, they just lack the required role.
function onGlobalError(error: unknown): void {
  if (error instanceof ApiError && error.status === 401) {
    // A background probe (e.g. AI capabilities) 401s by design on public auth
    // pages while logged out — never bounce the visitor away from them.
    if (typeof window !== 'undefined' && isPublicPage(window.location.pathname)) return;
    // Detect portal surface by URL prefix so we redirect to the right login.
    const isPortal = typeof window !== 'undefined' && window.location.pathname.startsWith('/portal');
    redirectToLogin(isPortal ? '/portal/login' : '/login');
  }
}

// Single TanStack Query client for the app. Created inside useState so it is
// instantiated once per browser session (not recreated on re-render, and never
// shared across requests on the server).
function makeQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError: onGlobalError }),
    mutationCache: new MutationCache({ onError: onGlobalError }),
    defaultOptions: {
      queries: {
        // Data is considered fresh for 30s — navigating back to a page within
        // that window serves from cache instead of refetching.
        staleTime: 30_000,
        // Keep unused query data for 5 min before garbage collection.
        gcTime: 5 * 60_000,
        // Never retry auth errors — a second attempt will fail the same way
        // and delay the redirect needlessly.
        retry: (failureCount, error) => {
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return false;
          return failureCount < 2;
        },
        retryDelay: (attempt) => Math.min(1_000 * 2 ** attempt, 30_000),
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(makeQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
