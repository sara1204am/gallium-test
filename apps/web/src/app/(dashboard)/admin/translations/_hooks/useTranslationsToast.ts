'use client';

import { useRef } from 'react';
import { useToast } from '@/context/ToastContext';

/**
 * Translation Manager toast hook — adapter that delegates to the global
 * `useToast()` context while preserving the `ref.current?.show({...})` API
 * that every caller in `/admin/translations/*` expects.
 */
export function useTranslationsToast() {
  const toast = useToast();

  const ref = useRef({
    show: (msg: { severity?: string; summary?: string; detail?: string; life?: number }) => {
      const sev = msg.severity as 'success' | 'error' | 'info' | 'warn' | undefined;
      if (sev === 'success') toast.success(msg.summary ?? '', msg.detail);
      else if (sev === 'error') toast.error(msg.summary ?? '', msg.detail);
      else if (sev === 'warn') toast.warn(msg.summary ?? '', msg.detail);
      else toast.info(msg.summary ?? '', msg.detail);
    },
  });
  // Keep the closure bound to the latest `toast` from the current render.
  ref.current.show = (msg) => {
    const sev = msg.severity as 'success' | 'error' | 'info' | 'warn' | undefined;
    if (sev === 'success') toast.success(msg.summary ?? '', msg.detail);
    else if (sev === 'error') toast.error(msg.summary ?? '', msg.detail);
    else if (sev === 'warn') toast.warn(msg.summary ?? '', msg.detail);
    else toast.info(msg.summary ?? '', msg.detail);
  };

  return ref;
}
