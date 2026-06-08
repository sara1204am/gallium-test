'use client';

// PUSH-005 — Web Push opt-in hook.
//
// Drives the browser permission + subscribe flow and persists the resulting
// subscription via POST /api/push/subscribe. State machine:
//   idle → subscribing → (subscribed | denied | unsupported | error)
// `optOut` removes the local browser subscription (the server marks the row
// revoked on the next failed delivery; an explicit revoke route is out of scope
// for PUSH-005).
import { useCallback, useEffect, useState } from 'react';
import { readCsrf } from '@/lib/csrf';

export type PushStatus =
  | 'idle'
  | 'unsupported'
  | 'subscribing'
  | 'subscribed'
  | 'denied'
  | 'error';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  // Back the view with a concrete ArrayBuffer so the result satisfies the DOM
  // `BufferSource` (ArrayBufferView<ArrayBuffer>) expected by applicationServerKey.
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function pushSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export interface UsePushSubscription {
  status: PushStatus;
  /** True while the initial existing-subscription check is in flight. */
  ready: boolean;
  optIn: () => Promise<void>;
  optOut: () => Promise<void>;
}

export function usePushSubscription(): UsePushSubscription {
  const [status, setStatus] = useState<PushStatus>('idle');
  const [ready, setReady] = useState(false);

  // On mount, reflect any pre-existing subscription so the card shows the right
  // state without forcing the user to re-opt-in.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!pushSupported()) {
        if (!cancelled) {
          setStatus('unsupported');
          setReady(true);
        }
        return;
      }
      try {
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        if (!cancelled) {
          if (existing) setStatus('subscribed');
          else if (Notification.permission === 'denied') setStatus('denied');
          else setStatus('idle');
        }
      } catch {
        if (!cancelled) setStatus('idle');
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const optIn = useCallback(async () => {
    if (!pushSupported()) {
      setStatus('unsupported');
      return;
    }
    setStatus('subscribing');
    try {
      const reg = await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setStatus('denied');
        return;
      }
      const vapidRes = await fetch('/api/push/vapid-public-key', { credentials: 'include' });
      if (!vapidRes.ok) {
        setStatus('error');
        return;
      }
      const { publicKey } = (await vapidRes.json()) as { publicKey: string };
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const json = sub.toJSON();
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
        body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys }),
      });
      if (!res.ok) {
        setStatus('error');
        return;
      }
      setStatus('subscribed');
    } catch {
      setStatus('error');
    }
  }, []);

  const optOut = useCallback(async () => {
    if (!pushSupported()) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) await existing.unsubscribe();
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  }, []);

  return { status, ready, optIn, optOut };
}
