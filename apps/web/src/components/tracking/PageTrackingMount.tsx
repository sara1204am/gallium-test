'use client';

// Thin Client Component that mounts `usePageTracking` inside the
// authenticated layout. Returns `null` — the hook owns all side effects.
import { usePageTracking } from '@/hooks/usePageTracking';

export function PageTrackingMount(): null {
  usePageTracking();
  return null;
}
