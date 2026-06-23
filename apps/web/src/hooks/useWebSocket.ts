'use client';

import { useEffect, useRef, useState } from 'react';
import { isPublicPage } from '@/lib/auth/public-pages';
import { useWsStore } from '@/store/wsStore';
import { useConnectivityStore } from '@/store/connectivityStore';
import { jwtAgeSec, readAccessTokenCookie } from '@/lib/auth/access-token';
import { refreshOnce } from '@/lib/auth/refresh-client';
import { notifySessionExpired } from '@/lib/auth/session-expired';

/** Worker close code for an auth failure (missing/expired/invalid token). */
const CLOSE_AUTH_FAILED = 4401;
/**
 * Exponential reconnect backoff. A worker restart (every deploy) drops the WS;
 * the connectivity store flips to "unstable" after 10s of WS-down while HTTP is
 * fine (see lib/sync/connectivity.ts WS_UNSTABLE_AFTER_MS). A flat 5s backoff
 * could cross that window on a brief blip, so start small and grow: ~1s, ~2s,
 * ~4s, ~8s, capped at ~10s, each ±20% jittered. Reset to the initial delay on a
 * successful 'connected'.
 */
const RECONNECT_INITIAL_MS = 1_000;
const RECONNECT_MAX_MS = 10_000;
const RECONNECT_JITTER = 0.2;
/** Access-token TTL is 15 min; refresh proactively past 10 min, skip-connect past 15. */
const PROACTIVE_REFRESH_AGE_SEC = 600;
const EXPIRED_AGE_SEC = 900;

export type WsStatus = 'idle' | 'connecting' | 'connected' | 'disconnected';

interface UseWebSocketOptions {
  onMessage?: (event: string, payload: unknown) => void;
  onStatusChange?: (status: WsStatus) => void;
}

interface UseWebSocketReturn {
  connected: boolean;
  status: WsStatus;
  lastMessage: { event: string; payload: unknown } | null;
}

export function useWebSocket(options?: UseWebSocketOptions): UseWebSocketReturn {
  const [status, setStatus] = useState<WsStatus>('idle');
  const [lastMessage, setLastMessage] = useState<{ event: string; payload: unknown } | null>(null);
  const onMessageRef = useRef(options?.onMessage);
  const onStatusRef = useRef(options?.onStatusChange);
  onMessageRef.current = options?.onMessage;
  onStatusRef.current = options?.onStatusChange;

  const updateStatus = (s: WsStatus) => {
    setStatus(s);
    onStatusRef.current?.(s);
    // Publish to the shared store (UX-005) so the connectivity reconciler and
    // <WsStatusBanner /> read WS health without each owning a socket.
    const store = useWsStore.getState();
    // 'connected' clears the drop timestamp; 'idle' (not even attempting — e.g.
    // a public page) also clears it so a stale timestamp from an earlier drop
    // can't make the connectivity reconciler flash "unstable" once we stop
    // trying. Only a real 'disconnected' records (or keeps) the drop time.
    const wsDisconnectedSince =
      s === 'disconnected'
        ? (store.wsDisconnectedSince ?? Date.now())
        : s === 'connected' || s === 'idle'
          ? null
          : store.wsDisconnectedSince;
    store.set({ status: s, wsDisconnectedSince });
  };

  useEffect(() => {
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL;
    if (!wsUrl || typeof window === 'undefined') return;

    let ws: WebSocket | null = null;
    let dead = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    // Current (un-jittered) backoff delay; doubles each retry, caps at the max,
    // and resets to the initial value on a successful 'connected'.
    let backoffMs = RECONNECT_INITIAL_MS;

    const scheduleReconnect = () => {
      if (dead) return;
      // Apply ±jitter so many tabs reconnecting after a worker restart don't
      // stampede the socket on the same tick.
      const jitter = backoffMs * RECONNECT_JITTER * (Math.random() * 2 - 1);
      const delay = Math.max(0, backoffMs + jitter);
      // Grow for the next attempt; capped so we stay under the unstable window.
      backoffMs = Math.min(backoffMs * 2, RECONNECT_MAX_MS);
      reconnectTimer = setTimeout(() => { if (!dead) connect(); }, delay);
    };

    // Drive a single coalesced silent refresh and act on the outcome: a fresh
    // token reconnects now, a genuine rejection evicts (the session_expired
    // guard then stops the loop), a network failure backs off and retries.
    const refreshOrEvict = () => {
      void (async () => {
        const result = await refreshOnce();
        if (dead) return;
        if (result === 'rotated') connect();
        else if (result === 'rejected') notifySessionExpired();
        else scheduleReconnect();
      })();
    };

    function connect() {
      if (dead) return;
      // Public, no-auth page (e.g. /login, /reset-password/<token>): a logged-out
      // visitor has no token, so opening a socket only earns a 4401 and the
      // refresh-or-evict path would spuriously flip the connectivity store to
      // `session_expired` on a page the user is legitimately allowed to sit on
      // (and broadcast `session_ended` cross-tab). Skip entirely — the effect
      // re-runs (fresh mount) after the next login, mirroring the guard below.
      if (typeof window !== 'undefined' && isPublicPage(window.location.pathname)) {
        // 'idle', not 'disconnected': we are deliberately NOT connecting here, so
        // this must not look like a WS outage to the connectivity reconciler
        // (which would otherwise flip to "unstable" after 10s).
        updateStatus('idle');
        return;
      }
      // Session already known dead: the HTTP layer owns the eviction + redirect.
      // Reconnecting would only spam the worker with 4401s, so stop here. The
      // effect re-runs (fresh mount) after the next login.
      if (useConnectivityStore.getState().status === 'session_expired') {
        updateStatus('disconnected');
        return;
      }

      const cookie = readAccessTokenCookie();
      const ageSec = cookie ? jwtAgeSec(cookie) : null;

      // Token already past its TTL: opening a socket now just earns a 4401.
      // Refresh-or-evict instead of hammering the worker (mirrors the bell
      // socket's skip-connect guard).
      if (ageSec !== null && ageSec > EXPIRED_AGE_SEC) {
        updateStatus('disconnected');
        refreshOrEvict();
        return;
      }

      // Token still valid but aging: top it up in the background (fire-and-forget)
      // so the next reconnect never falls into the expired branch above.
      if (ageSec !== null && ageSec > PROACTIVE_REFRESH_AGE_SEC) {
        void fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
      }

      updateStatus('connecting');
      try {
        ws = new WebSocket(wsUrl as string);

        ws.onopen = () => {
          if (dead) return;
          // Healthy again: reset the backoff so the next drop starts fast.
          backoffMs = RECONNECT_INITIAL_MS;
          updateStatus('connected');
        };

        ws.onclose = (e) => {
          if (dead) return;
          updateStatus('disconnected');
          // 4401 = auth failure: don't fast-reconnect into another rejection —
          // refresh-or-evict so a re-minted token reconnects and a dead session
          // evicts. Any other close (network drop) just backs off and retries.
          if (e.code === CLOSE_AUTH_FAILED) refreshOrEvict();
          else scheduleReconnect();
        };

        ws.onerror = () => {
          if (!dead) updateStatus('disconnected');
        };

        ws.onmessage = (e) => {
          if (dead) return;
          try {
            const msg = JSON.parse(e.data as string) as { event: string; payload: unknown };
            setLastMessage(msg);
            useWsStore.getState().set({ lastMessage: msg });
            onMessageRef.current?.(msg.event, msg.payload);
          } catch {
            // ignore malformed frames
          }
        };
      } catch {
        if (!dead) updateStatus('disconnected');
        scheduleReconnect();
      }
    }

    connect();

    return () => {
      dead = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { connected: status === 'connected', status, lastMessage };
}
