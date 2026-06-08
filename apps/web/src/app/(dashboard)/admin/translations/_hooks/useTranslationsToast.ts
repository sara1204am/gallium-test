'use client';

import { createContext, useContext, type RefObject } from 'react';
import type { Toast } from 'primereact/toast';

/**
 * Context that exposes the module-level PrimeReact `Toast` ref mounted by
 * the Translation Manager layout. Components within `/admin/translations/*`
 * call `useTranslationsToast()` and invoke `toast.show({ severity, summary,
 * detail })` to surface status messages.
 *
 * The ref is provided by the layout so the same `<Toast>` instance is
 * reused for the entire module (avoids stacking-context collisions with
 * the global toaster from the app shell).
 */
export const TranslationsToastContext = createContext<RefObject<Toast | null> | null>(null);

export function useTranslationsToast(): RefObject<Toast | null> {
  const ref = useContext(TranslationsToastContext);
  if (!ref) {
    throw new Error(
      'useTranslationsToast() must be used inside the /admin/translations layout.',
    );
  }
  return ref;
}
