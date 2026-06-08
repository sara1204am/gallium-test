'use client';

import { useRef, type ReactNode } from 'react';
import { Toast } from 'primereact/toast';
import { TranslationsToastContext } from '../_hooks/useTranslationsToast';

/**
 * Mounts the module-level PrimeReact <Toast> once and exposes its ref via
 * context so any descendant can call `toast.show({...})`. Kept in a separate
 * client component so the `layout.tsx` server component can stay server.
 */
export function TranslationsToastProvider({ children }: { children: ReactNode }) {
  const toastRef = useRef<Toast | null>(null);
  return (
    <TranslationsToastContext.Provider value={toastRef}>
      {children}
      <Toast ref={toastRef} position="bottom-right" />
    </TranslationsToastContext.Provider>
  );
}
