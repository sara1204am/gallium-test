'use client';

// Form Engine — useMediaQuery (responsive layout switching).
//
// SSR-safe `window.matchMedia` wrapper used by the Workbench + Editor screens
// to swap layouts on narrow viewports without touching desktop behavior.
//
//   const isMobile  = useMediaQuery('(max-width: 640px)');
//   const isTablet  = useMediaQuery('(max-width: 1024px)');
//
// Starts `false` on the server / first render so the SSR markup always matches
// the desktop layout (avoids hydration mismatches). After mount it syncs to the
// actual viewport and subscribes to `change` events. Returns `false` if the
// browser lacks `matchMedia` (very old / jsdom without polyfill).

import { useEffect, useState } from 'react';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(query);
    const sync = () => setMatches(mql.matches);
    sync();
    mql.addEventListener('change', sync);
    return () => mql.removeEventListener('change', sync);
  }, [query]);

  return matches;
}

/** Common Form Engine breakpoints (mirror the CSS in form-engine.css). */
export const FE_BREAKPOINT_MOBILE = '(max-width: 640px)';
export const FE_BREAKPOINT_TABLET = '(max-width: 1024px)';
