'use client';

// Notifies every connected client when translations are republished so the
// user can reload to pick up the new strings.
//
// next-intl loads `messages/<locale>.json` statically at request time, so a
// soft `router.refresh()` is NOT enough — only a full `window.location.reload()`
// re-runs the request handler with the fresh catalogs.
//
// Three signals drive the prompt:
//  1. Live: the worker `hub.broadcast('translations:published', …)` on publish —
//     reaches everyone currently connected.
//  2. Reconnect: a broadcast is fire-and-forget, so a client that was offline
//     misses it. On every reconnect we re-fetch the published version and
//     compare against the baseline captured at page load.
//  3. Polling fallback: while the socket is NOT connected (e.g. NEXT_PUBLIC_WS_URL
//     unset, or WS down) we poll the published version so the prompt still works.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { TranslationsPublishedEvent } from '@ga10/shared';
import { useWebSocket, type WsStatus } from '@/hooks/useWebSocket';
import { getPublishedVersion } from '@/lib/api/translations';

export function TranslationsRefreshBanner() {
  const t = useTranslations('translationsRefresh');
  // Version the page was rendered with; a higher one means stale strings.
  const baselineRef = useRef<number | null>(null);
  // Highest version observed (live or fetched) — used to ack on dismiss.
  const latestRef = useRef<number>(0);
  const wasDisconnectedRef = useRef(false);
  const [show, setShow] = useState(false);

  const consider = useCallback((version: number) => {
    if (version > latestRef.current) latestRef.current = version;
    if (baselineRef.current === null) {
      baselineRef.current = version; // first sighting = baseline
    } else if (version > baselineRef.current) {
      setShow(true);
    }
  }, []);

  const checkVersion = useCallback(async () => {
    try {
      const { version } = await getPublishedVersion();
      consider(version);
    } catch {
      // transient — the next reconnect / broadcast will re-check
    }
  }, [consider]);

  // Baseline ≈ the catalogs the page rendered with.
  useEffect(() => {
    void checkVersion();
  }, [checkVersion]);

  const onMessage = useCallback(
    (event: string, payload: unknown) => {
      if (event !== 'translations:published') return;
      consider((payload as TranslationsPublishedEvent).versionNumber);
    },
    [consider],
  );

  const onStatusChange = useCallback(
    (status: WsStatus) => {
      if (status === 'disconnected') {
        wasDisconnectedRef.current = true;
      } else if (status === 'connected' && wasDisconnectedRef.current) {
        wasDisconnectedRef.current = false;
        void checkVersion(); // may have missed a broadcast while offline
      }
    },
    [checkVersion],
  );

  const { connected } = useWebSocket({ onMessage, onStatusChange });

  // Fallback: poll while the socket isn't connected so the prompt still appears
  // without a working WebSocket. When connected, the live broadcast handles it.
  useEffect(() => {
    if (connected) return;
    const id = setInterval(() => void checkVersion(), 45_000);
    return () => clearInterval(id);
  }, [connected, checkVersion]);

  const dismiss = useCallback(() => {
    // Acknowledge everything seen so far; only a strictly newer publish re-prompts.
    baselineRef.current = latestRef.current;
    setShow(false);
  }, []);

  if (!show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-xl border border-[var(--color-border,#e2e8f0)] bg-[var(--color-surface,#fff)] p-3 shadow-lg"
    >
      <i className="pi pi-language text-[var(--color-primary,#2563eb)]" aria-hidden="true" />
      <span className="flex-1 text-sm">{t('message')}</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-md bg-[var(--color-primary,#2563eb)] px-3 py-1.5 text-xs font-semibold text-white"
      >
        {t('action')}
      </button>
      <button
        type="button"
        onClick={dismiss}
        className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--color-text-muted,#475569)]"
      >
        {t('dismiss')}
      </button>
    </div>
  );
}
