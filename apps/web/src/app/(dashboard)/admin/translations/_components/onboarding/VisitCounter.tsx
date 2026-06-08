'use client';

/**
 * Client-only mount that bumps `localStorage.ga10_tm_visit_count` once per
 * page mount. SpotlightTour #5 (Analyze with AI) only triggers on the 2nd+
 * visit, so this counter feeds that logic.
 */
import { useEffect } from 'react';

const KEY = 'ga10_tm_visit_count';

export function VisitCounter() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const current = Number(window.localStorage.getItem(KEY) ?? '0');
    window.localStorage.setItem(KEY, String(Number.isFinite(current) ? current + 1 : 1));
  }, []);
  return null;
}

export function readVisitCount(): number {
  if (typeof window === 'undefined') return 0;
  const v = Number(window.localStorage.getItem(KEY) ?? '0');
  return Number.isFinite(v) ? v : 0;
}
