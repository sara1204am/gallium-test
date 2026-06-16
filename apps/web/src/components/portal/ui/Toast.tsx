// Toast — provider + `useToast()` hook (ported from primitives.jsx). Bottom-
// right stack, left accent bar by type, auto-dismiss after 5s (spec §3.4/§3.7).
//
// The stack is rendered through a React portal onto `document.body` so toasts
// escape any overflow/transform context; the `.portal-toast-wrap` class alias
// in portal.css styles it even outside `.portal-root`.
'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: string;
  type: ToastType;
  msg: React.ReactNode;
  desc?: React.ReactNode;
  duration?: number;
}

/** Per-type config: glyph name + CSS colour var for the leading icon. */
const TOAST_ICON: Record<ToastType, string> = {
  success: 'checkCircle',
  error: 'alertCircle',
  info: 'info',
  warning: 'alertTri',
};
const TOAST_COLOR: Record<ToastType, string> = {
  success: 'var(--success)',
  error: 'var(--danger)',
  info: 'var(--info)',
  warning: 'var(--warning)',
};

export interface ToastApi {
  success: (msg: React.ReactNode, desc?: React.ReactNode) => void;
  error: (msg: React.ReactNode, desc?: React.ReactNode) => void;
  info: (msg: React.ReactNode, desc?: React.ReactNode) => void;
  warning: (msg: React.ReactNode, desc?: React.ReactNode) => void;
  /** Manually dismiss everything (rarely needed). */
  dismissAll: () => void;
}

const ToastCtx = createContext<ToastApi | null>(null);

/** Access the toast API. Must be used under a <ToastProvider>. */
export function useToast(): ToastApi {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast must be used within a <ToastProvider>');
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  // SSR guard — portals require document.body, only available after mount.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const remove = useCallback((id: string) => {
    setToasts((arr) => arr.filter((x) => x.id !== id));
    const t = timers.current.get(id);
    if (t) {
      clearTimeout(t);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (type: ToastType, msg: React.ReactNode, desc?: React.ReactNode, duration = 5000) => {
      const id = Math.random().toString(36).slice(2);
      setToasts((arr) => [...arr, { id, type, msg, desc, duration }]);
      const timer = setTimeout(() => remove(id), duration);
      timers.current.set(id, timer);
    },
    [remove],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (m, d) => push('success', m, d),
      error: (m, d) => push('error', m, d),
      info: (m, d) => push('info', m, d),
      warning: (m, d) => push('warning', m, d),
      dismissAll: () => setToasts([]),
    }),
    [push],
  );

  const stack = (
    <section className="portal-toast-wrap toast-wrap" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          <Icon name={TOAST_ICON[t.type]} size={18} color={TOAST_COLOR[t.type]} style={{ marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{t.msg}</div>
            {t.desc ? (
              <div style={{ fontSize: 13, color: 'var(--fg-muted)', marginTop: 2 }}>{t.desc}</div>
            ) : null}
          </div>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => remove(t.id)}
            aria-label="Dismiss"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </section>
  );

  return (
    <ToastCtx.Provider value={api}>
      {children}
      {mounted ? createPortal(stack, document.body) : null}
    </ToastCtx.Provider>
  );
}
