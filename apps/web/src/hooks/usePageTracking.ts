'use client';

// usePageTracking — capture client-side route changes and user interactions
// (`page.view`, `form.submit`, `action.click`) and ship them in batches to
// `POST /api/log/client-events`.
//
// Mount once, in an authenticated layout (e.g. `(dashboard)/layout.tsx`)
// via the `<PageTrackingMount />` shim. The hook itself does not render.
//
// Buffering rules (see reqs.md 2321-2375):
//   - Flush every 10s OR when 20 events accumulate, whichever first.
//   - Flush on `beforeunload` via `navigator.sendBeacon` (no fetch — the
//     browser kills in-flight fetch on unload).
//   - On network failure: emit ONE `warn`, drop the batch, do NOT retry.
//
// Tracking is suppressed for unauthenticated routes (`/login`, `/portal`,
// any `/api/*`) as a belt-and-braces guard; the layout we mount into is
// already auth-gated by Next.js middleware.
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import type { ClientTrackingEvent } from '@ga10/shared';
import { useEventBufferStore } from '@/store/event-buffer.store';
import { clientLogger } from '@/lib/client-logger';

const FLUSH_ENDPOINT = '/api/log/client-events';
const FLUSH_INTERVAL_MS = 10_000;
const FLUSH_BATCH_SIZE = 20;

const SUPPRESSED_PREFIXES = ['/login', '/portal', '/api'];

function isTrackablePath(path: string | null): path is string {
  if (!path) return false;
  return !SUPPRESSED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

function findTrackAncestor(start: EventTarget | null): HTMLElement | null {
  let node: Node | null = start instanceof Node ? start : null;
  while (node) {
    if (node instanceof HTMLElement && typeof node.dataset.track === 'string') {
      return node;
    }
    node = node.parentNode;
  }
  return null;
}

export function usePageTracking(): void {
  const pathname = usePathname();
  const addEvent = useEventBufferStore((s) => s.addEvent);

  // Pending batch for HTTP flush. Separate from the store's rolling buffer
  // because the store keeps the *last 50* events forever (for Task 3), while
  // pendingRef must drain after each successful POST.
  const pendingRef = useRef<ClientTrackingEvent[]>([]);
  // Stable closure for event listeners — they're attached once on mount.
  const flushRef = useRef<(useBeacon?: boolean) => void>(() => {});

  // Build and attach the flush function on every render so it closes over
  // the latest `pathname`, but expose it via a ref so the once-attached
  // DOM listeners can read the current version.
  useEffect(() => {
    const flush = (useBeacon = false): void => {
      if (pendingRef.current.length === 0) return;
      const events = pendingRef.current;
      pendingRef.current = [];
      const body = JSON.stringify({ events });

      if (useBeacon) {
        try {
          const blob = new Blob([body], { type: 'application/json' });
          navigator.sendBeacon(FLUSH_ENDPOINT, blob);
        } catch {
          clientLogger.warn('beacon failed', { count: events.length });
        }
        return;
      }

      void fetch(FLUSH_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        credentials: 'same-origin',
        keepalive: true,
      })
        .then((res) => {
          if (!res.ok) {
            clientLogger.warn('flush failed', {
              count: events.length,
              status: res.status,
            });
          }
        })
        .catch(() => {
          clientLogger.warn('flush failed', { count: events.length });
        });
    };
    flushRef.current = flush;
  });

  const push = useRef((event: ClientTrackingEvent): void => {
    addEvent(event);
    pendingRef.current.push(event);
    if (pendingRef.current.length >= FLUSH_BATCH_SIZE) {
      flushRef.current(false);
    }
  });

  // Pathname-change effect: fire a `page.view` event whenever the route
  // changes (including the initial mount).
  useEffect(() => {
    if (!isTrackablePath(pathname)) return;
    push.current({
      eventType: 'page.view',
      name: 'page.view',
      path: pathname,
      timestamp: Date.now(),
    });
  }, [pathname]);

  // One-time setup: interval flush, beforeunload, delegated DOM listeners.
  useEffect(() => {
    const interval = window.setInterval(() => {
      flushRef.current(false);
    }, FLUSH_INTERVAL_MS);

    const onBeforeUnload = (): void => {
      flushRef.current(true);
    };

    const onClick = (e: Event): void => {
      const el = findTrackAncestor(e.target);
      if (!el) return;
      const name = el.dataset.track;
      if (!name) return;
      const path = window.location.pathname;
      if (!isTrackablePath(path)) return;
      push.current({
        eventType: 'action.click',
        name,
        path,
        timestamp: Date.now(),
      });
    };

    const onSubmit = (e: Event): void => {
      const target = e.target;
      if (!(target instanceof HTMLFormElement)) return;
      const name = target.dataset.track;
      if (!name) return;
      const path = window.location.pathname;
      if (!isTrackablePath(path)) return;
      push.current({
        eventType: 'form.submit',
        name,
        path,
        timestamp: Date.now(),
      });
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
      // Final flush on unmount so we don't lose buffered events when the
      // tracker is torn down (e.g. user navigates to /login).
      flushRef.current(false);
    };
  }, []);
}
