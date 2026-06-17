'use client';

// Single-instance host for the imperative confirm() API. Mounted once (next to
// ToastProvider in Providers.tsx) so any client component can call
// useConfirmAction() and await a boolean — no per-screen <Dialog>/useState.
// Single-flight: one modal at a time; a concurrent confirm() resolves false.
import { createContext, useCallback, useRef, useState } from 'react';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import type { ConfirmActionOptions } from './types';

export type ConfirmFn = (options: ConfirmActionOptions) => Promise<boolean>;

export const ConfirmActionContext = createContext<ConfirmFn | null>(null);

export function ConfirmActionProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmActionOptions | null>(null);
  const [visible, setVisible] = useState(false);
  const settleRef = useRef<((value: boolean) => void) | null>(null);
  const openRef = useRef(false);

  // Resolve the pending promise exactly once and close. Subsequent calls
  // (e.g. the dialog's own onClose firing after onConfirm) are no-ops.
  const settle = useCallback((value: boolean) => {
    const fn = settleRef.current;
    settleRef.current = null;
    openRef.current = false;
    setVisible(false);
    fn?.(value);
  }, []);

  const confirm = useCallback<ConfirmFn>((opts) => {
    if (openRef.current) {
      if (process.env.NODE_ENV !== 'production') {
        // biome-ignore lint/suspicious/noConsole: dev-only single-flight warning, guarded by NODE_ENV.
        console.warn('[ConfirmActionProvider] A confirm dialog is already open; the concurrent confirm() resolves false.');
      }
      return Promise.resolve(false);
    }
    openRef.current = true;
    setOptions(opts);
    setVisible(true);
    return new Promise<boolean>((resolve) => {
      settleRef.current = resolve;
    });
  }, []);

  return (
    <ConfirmActionContext.Provider value={confirm}>
      {children}
      {options ? (
        <ConfirmActionDialog
          {...options}
          visible={visible}
          onClose={() => settle(false)}
          onConfirm={() => settle(true)}
          onCancel={() => settle(false)}
        />
      ) : null}
    </ConfirmActionContext.Provider>
  );
}
