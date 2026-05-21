'use client';

// Thin Client Component that mounts `useConsoleCapture` inside the
// authenticated layout. Returns `null` — the hook owns all side effects.
import { useConsoleCapture } from '@/hooks/useConsoleCapture';

export function ConsoleCaptureMount(): null {
  useConsoleCapture();
  return null;
}
