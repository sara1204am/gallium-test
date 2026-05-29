'use client';

import { createContext, useCallback, useContext, useRef } from 'react';
import { Toast, type ToastMessage } from 'primereact/toast';
import { Button } from 'primereact/button';

/** Options for the `undo` toast variant. */
export interface UndoToastOptions {
  /** Optional secondary line under the summary. */
  detail?: string;
  /** Localized label for the action button (caller passes the translated string). */
  actionLabel: string;
  /** Invoked when the user clicks the action button; the toast is dismissed after. */
  onUndo: () => void;
  /** Auto-dismiss duration in ms. Defaults to a longer 6000ms so the user can react. */
  life?: number;
}

interface ToastApi {
  success: (summary: string, detail?: string) => void;
  error: (summary: string, detail?: string) => void;
  info: (summary: string, detail?: string) => void;
  warn: (summary: string, detail?: string) => void;
  /**
   * Show an undoable toast: an info-style message with an action button that
   * runs `onUndo` and dismisses the toast. Longer default life than the other
   * variants so the user has time to react.
   */
  undo: (summary: string, options: UndoToastOptions) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const ref = useRef<Toast>(null);

  const show = useCallback((msg: ToastMessage) => {
    ref.current?.show(msg);
  }, []);

  const clear = useCallback(() => {
    ref.current?.clear();
  }, []);

  const api: ToastApi = {
    success: (summary, detail) => show({ severity: 'success', summary, detail, life: 4000 }),
    error:   (summary, detail) => show({ severity: 'error',   summary, detail, life: 6000 }),
    info:    (summary, detail) => show({ severity: 'info',    summary, detail, life: 4000 }),
    warn:    (summary, detail) => show({ severity: 'warn',    summary, detail, life: 5000 }),
    undo: (summary, { detail, actionLabel, onUndo, life = 6000 }) =>
      show({
        severity: 'info',
        life,
        // Custom content keeps the existing four variants untouched while
        // rendering an inline action button for the undo flow.
        content: (
          <div className="flex flex-col gap-2 w-full">
            <div className="flex flex-col">
              <span className="font-semibold text-sm">{summary}</span>
              {detail ? <span className="text-xs opacity-80">{detail}</span> : null}
            </div>
            <Button
              label={actionLabel}
              icon="pi pi-undo"
              size="small"
              text
              className="self-start p-0"
              onClick={() => {
                onUndo();
                clear();
              }}
            />
          </div>
        ),
      }),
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
