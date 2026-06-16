'use client';

import { useEffect, useRef, useState } from 'react';
import type { NotificationEvent } from '@ga10/shared';
import { jwtAgeSec, readAccessTokenCookie } from '@/lib/auth/access-token';

export type NotificationSocketStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'fallback';

interface UseNotificationSocketOptions {
  onNotification?: (event: NotificationEvent) => void;
  onStatusChange?: (status: NotificationSocketStatus) => void;
}

interface UseNotificationSocketReturn {
  status: NotificationSocketStatus;
  connected: boolean;
}

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1_000;

export function useNotificationSocket(
  options?: UseNotificationSocketOptions,
): UseNotificationSocketReturn {
  const [status, setStatus] = useState<NotificationSocketStatus>('idle');

  const onNotificationRef = useRef(options?.onNotification);
  const onStatusRef = useRef(options?.onStatusChange);
  onNotificationRef.current = options?.onNotification;
  onStatusRef.current = options?.onStatusChange;

  useEffect(() => {
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL;
    if (!wsUrl || typeof window === 'undefined') return;

    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryCount = 0;
    let dead = false;

    const updateStatus = (s: NotificationSocketStatus) => {
      if (dead) return;
      setStatus(s);
      onStatusRef.current?.(s);
    };

    const connect = () => {
      if (dead) return;
      // If the cached access token is already past its TTL, skip the connect
      // entirely — the worker would reject it (logged as debug) and we'd just
      // burn the 3-retry budget hammering it. The HTTP silent refresh will
      // re-mint the token on the next API call; until then the bell stays
      // in 'fallback' (polling), which is the expected degraded UX.
      const cookie = readAccessTokenCookie();
      const ageSec = cookie ? jwtAgeSec(cookie) : null;
      if (ageSec !== null && ageSec > 900) {
        updateStatus('fallback');
        return;
      }
      updateStatus('connecting');
      try {
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          if (dead) return;
          retryCount = 0;
          updateStatus('connected');
        };

        ws.onclose = () => {
          if (dead) return;
          if (retryCount >= MAX_RETRIES) {
            updateStatus('fallback');
            return;
          }
          updateStatus('disconnected');
          const delay = BASE_DELAY_MS * 2 ** retryCount;
          retryCount += 1;
          retryTimer = setTimeout(() => {
            if (!dead) connect();
          }, delay);
        };

        ws.onerror = () => {
          // onclose follows; handle reconnect there to avoid double-scheduling.
        };

        ws.onmessage = (e) => {
          if (dead) return;
          try {
            const msg = JSON.parse(e.data as string) as { event: string; payload: unknown };
            if (msg.event === 'notification:new') {
              onNotificationRef.current?.(msg.payload as NotificationEvent);
            }
          } catch {
            // ignore malformed frames
          }
        };
      } catch {
        if (dead) return;
        if (retryCount >= MAX_RETRIES) {
          updateStatus('fallback');
          return;
        }
        const delay = BASE_DELAY_MS * 2 ** retryCount;
        retryCount += 1;
        retryTimer = setTimeout(() => {
          if (!dead) connect();
        }, delay);
      }
    };

    connect();

    return () => {
      dead = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { status, connected: status === 'connected' };
}
