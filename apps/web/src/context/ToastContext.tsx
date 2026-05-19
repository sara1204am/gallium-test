'use client';

import { createContext, useCallback, useContext, useRef } from 'react';
import { Toast, type ToastMessage } from 'primereact/toast';

interface ToastApi {
  success: (summary: string, detail?: string) => void;
  error: (summary: string, detail?: string) => void;
  info: (summary: string, detail?: string) => void;
  warn: (summary: string, detail?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const ref = useRef<Toast>(null);

  const show = useCallback((msg: ToastMessage) => {
    ref.current?.show(msg);
  }, []);

  const api: ToastApi = {
    success: (summary, detail) => show({ severity: 'success', summary, detail, life: 4000 }),
    error:   (summary, detail) => show({ severity: 'error',   summary, detail, life: 6000 }),
    info:    (summary, detail) => show({ severity: 'info',    summary, detail, life: 4000 }),
    warn:    (summary, detail) => show({ severity: 'warn',    summary, detail, life: 5000 }),
  };

  return (
    <ToastContext.Provider value={api}>
      <Toast ref={ref} position="bottom-right" />
      {children}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
