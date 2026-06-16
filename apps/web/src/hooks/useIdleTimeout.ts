'use client';

// Client-side inactivity tracker (AUTH-006).
//
// `@ng-idle/core` equivalent for the Next.js app: counts milliseconds since
// the last user activity, fires `onWarning` at `idleMs - warningMs`, and
// `onTimeout` at `idleMs`. Activity events (mousemove / keydown / scroll /
// touchstart / click / visibilitychange) reset the timer. Listeners are
// attached at the document level with passive + capture to avoid interfering
// with the page's own handlers.
//
// This is CLIENT-SIDE only: the server still trusts the JWT until its
// natural expiry (or until a refresh is forced). If we ever need a
// server-enforced idle limit we'll need a `lastActivityAt` column on
// `user` / `session` and a heartbeat endpoint — out of scope for v1.
//
// Returns a stable `{ reset, pause, resume }` controller so the consumer
// (AppShell) can pause the timer when the user is in a flow that should
// not be interrupted (e.g. an open confirmation dialog, a video player).
import { useCallback, useEffect, useRef } from 'react';
import { postActivity, subscribeSessionChannel } from '@/lib/auth/session-channel';

const ACTIVITY_EVENTS = [
  'mousemove',
  'keydown',
  'scroll',
  'touchstart',
  'click',
  'visibilitychange',
] as const;

// `mousemove` fires constantly. Throttle resets to once per second so the
// timer math stays stable (otherwise the idle count would always be ~0).
const THROTTLE_MS = 1_000;

export interface UseIdleTimeoutOptions {
  /** Total inactivity before `onTimeout` fires. Required. */
  idleMs: number;
  /**
   * Window before `onTimeout` during which `onWarning` fires (a single time,
   * when the warning timer elapses). Set to 0 to skip the warning phase.
   * Default 60_000.
   */
  warningMs?: number;
  /** Fired once when the warning window opens. */
  onWarning?: () => void;
  /** Fired once when total idle time elapses. */
  onTimeout: () => void;
}

export interface UseIdleTimeoutReturn {
  reset: () => void;
  pause: () => void;
  resume: () => void;
}

export function useIdleTimeout(options: UseIdleTimeoutOptions): UseIdleTimeoutReturn {
  const { idleMs, warningMs = 60_000, onWarning, onTimeout } = options;
  // Refs let the timers/handlers always see the latest callback without
  // forcing the effect to re-bind every render.
  const onWarningRef = useRef(onWarning);
  const onTimeoutRef = useRef(onTimeout);
  onWarningRef.current = onWarning;
  onTimeoutRef.current = onTimeout;

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastResetRef = useRef<number>(Date.now());
  const pausedRef = useRef<boolean>(false);
  const firedWarningRef = useRef<boolean>(false);
  const firedTimeoutRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    if (idleTimerRef.current !== null) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (warningTimerRef.current !== null) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
  }, []);

  const schedule = useCallback(() => {
    clearTimers();
    firedWarningRef.current = false;
    firedTimeoutRef.current = false;
    lastResetRef.current = Date.now();
    if (warningMs > 0 && onWarningRef.current) {
      warningTimerRef.current = setTimeout(() => {
        if (pausedRef.current) return;
        if (firedWarningRef.current) return;
        firedWarningRef.current = true;
        onWarningRef.current?.();
      }, Math.max(0, idleMs - warningMs));
    }
    idleTimerRef.current = setTimeout(() => {
      if (pausedRef.current) return;
      if (firedTimeoutRef.current) return;
      firedTimeoutRef.current = true;
      onTimeoutRef.current();
    }, idleMs);
  }, [clearTimers, idleMs, warningMs]);

  const reset = useCallback(() => {
    if (pausedRef.current) return;
    schedule();
  }, [schedule]);

  const pause = useCallback(() => {
    pausedRef.current = true;
    clearTimers();
  }, [clearTimers]);

  const resume = useCallback(() => {
    pausedRef.current = false;
    schedule();
  }, [schedule]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    let lastThrottle = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastThrottle < THROTTLE_MS) return;
      lastThrottle = now;
      reset();
      // Tell other tabs this user is active so their idle timer resets too
      // (AUTH-008). postActivity is itself throttled, so the cross-tab traffic
      // stays sparse even though local activity is frequent.
      postActivity();
    };
    for (const evt of ACTIVITY_EVENTS) {
      document.addEventListener(evt, onActivity, { capture: true, passive: true });
    }
    // Another tab reported activity → reset our timer locally (do NOT
    // re-broadcast; that would echo forever).
    const unsubscribe = subscribeSessionChannel((msg) => {
      if (msg.type === 'activity') reset();
    });
    schedule();
    return () => {
      for (const evt of ACTIVITY_EVENTS) {
        document.removeEventListener(evt, onActivity, { capture: true } as EventListenerOptions);
      }
      unsubscribe();
      clearTimers();
    };
    // schedule/reset are stable via useCallback; we intentionally bind the
    // effect to idleMs/warningMs so a config change re-arms the timer.
  }, [reset, schedule, clearTimers, idleMs, warningMs]);

  return { reset, pause, resume };
}
