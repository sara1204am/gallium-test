'use client';

import { useEffect, useRef, useState } from 'react';
import { useWsStore } from '@/store/wsStore';
import { jwtAgeSec, readAccessTokenCookie } from '@/lib/auth/access-token';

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
    const wsDisconnectedSince =
      s === 'disconnected'
        ? (store.wsDisconnectedSince ?? Date.now())
        : s === 'connected'
          ? null
          : store.wsDisconnectedSince;
    store.set({ status: s, wsDisconnectedSince });
  };

  useEffect(() => {
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL;
    if (!wsUrl || typeof window === 'undefined') return;

    let ws: WebSocket | null = null;
    let dead = false;

    function connect() {
      if (dead) return;
      updateStatus('connecting');
      // Proactive silent refresh if the cached access token is older than 10 min
      // (TTL is 15 min). Avoids the WS reconnecting with an expired token when
      // the HTTP silent refresh hasn't fired yet on this tab.
      const cookie = readAccessTokenCookie();
      const ageSec = cookie ? jwtAgeSec(cookie) : null;
      if (ageSec !== null && ageSec > 600) {
        void fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
      }
      try {
        ws = new WebSocket(wsUrl as string);

        ws.onopen = () => {
          if (!dead) updateStatus('connected');
        };

        ws.onclose = () => {
          if (dead) return;
          updateStatus('disconnected');
          // Reconnect after 5 s
          setTimeout(() => { if (!dead) connect(); }, 5_000);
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
      }
    }

    connect();

    return () => {
      dead = true;
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { connected: status === 'connected', status, lastMessage };
}
