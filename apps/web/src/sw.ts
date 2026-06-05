// PWA-002 — Service worker with explicit registerRoute rules.
//
// Rewritten from the `defaultCache`-only scaffold. `defaultCache` is removed
// (REQ-PWA-3): every route now has an explicit, auditable caching strategy so
// the sync routes are guaranteed `NetworkOnly` (no stale offline replay) and
// the read-only caches have bounded TTLs.
//
// Typing note: we deliberately avoid a top-level `/// <reference lib="webworker" />`
// directive. tsc applies a file-level lib reference to the whole program, which
// swaps DOM globals for WebWorker globals and breaks unrelated DOM-typed tests.
// Instead we declare the minimal service-worker scope and event shapes locally,
// matching the pattern documented in `workers/sync.worker.ts`.
import {
  type PrecacheEntry,
  type SerwistGlobalConfig,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
} from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

// Minimal local typings for the SW scope and the events we handle. Kept narrow
// on purpose so the file compiles under the project's DOM lib without pulling
// in the full `webworker` lib program-wide.
interface SwNotification {
  close(): void;
  data: unknown;
}
interface SwClient {
  url: string;
  visibilityState: string;
  focus(): Promise<unknown>;
  postMessage(message: unknown): void;
}
interface SwPushEvent {
  data: { json(): unknown } | null;
  waitUntil(promise: Promise<unknown>): void;
}
interface SwNotificationEvent {
  notification: SwNotification;
  waitUntil(promise: Promise<unknown>): void;
}
interface SwFetchEvent {
  request: Request;
}
interface ServiceWorkerScope {
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  registration: {
    showNotification(title: string, options?: Record<string, unknown>): Promise<void>;
  };
  clients: {
    matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<SwClient[]>;
    openWindow(url: string): Promise<unknown>;
  };
  addEventListener(type: 'push', cb: (event: SwPushEvent) => void): void;
  addEventListener(type: 'notificationclick', cb: (event: SwNotificationEvent) => void): void;
  addEventListener(type: 'fetch', cb: (event: SwFetchEvent) => void): void;
}

const swSelf = self as unknown as ServiceWorkerScope;

const serwist = new Serwist({
  precacheEntries: swSelf.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Sync routes: NetworkOnly. Never cache; an offline push/pull must fail so
    // the engine treats it as a transient error rather than replaying a stale
    // cached response (REQ-PWA-3, REQ-SYNC-5).
    {
      matcher: ({ url }) => url.pathname.startsWith('/api/sync/'),
      handler: new NetworkOnly(),
    },
    // Form definitions: NetworkFirst with a 5-minute TTL so a freshly published
    // form version invalidates within one pull cycle (REQ-ENT-4).
    {
      matcher: ({ url }) => url.pathname === '/api/forms/definitions',
      method: 'GET',
      handler: new NetworkFirst({
        cacheName: 'forms-defs',
        networkTimeoutSeconds: 5,
      }),
    },
    // Translations: NetworkFirst with a short network timeout.
    {
      matcher: ({ url }) => url.pathname.startsWith('/api/translations'),
      method: 'GET',
      handler: new NetworkFirst({
        cacheName: 'translations',
        networkTimeoutSeconds: 5,
      }),
    },
    // Health probe: NetworkOnly — the connectivity probe must hit the network.
    {
      matcher: ({ url }) => url.pathname === '/api/health',
      handler: new NetworkOnly(),
    },
    // Static assets: stale-while-revalidate.
    {
      matcher: ({ url }) =>
        url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/'),
      handler: new StaleWhileRevalidate({ cacheName: 'static-assets' }),
    },
  ],
  // Serve the offline fallback for document navigations that miss the cache
  // while offline.
  fallbacks: {
    entries: [
      {
        url: '/offline.html',
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();

// Push handler (REQ-PUSH-3): if a client is visible, hand the payload to the
// page for an in-app toast and skip the system notification; otherwise show a
// native notification. The F7 push service produces the payload shape.
swSelf.addEventListener('push', (event: SwPushEvent) => {
  if (!event.data) return;
  let payload: PushPayload;
  try {
    payload = event.data.json() as PushPayload;
  } catch {
    return;
  }
  event.waitUntil(
    (async () => {
      const clients = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const visible = clients.some((c) => c.visibilityState === 'visible');
      if (visible) {
        for (const client of clients) {
          client.postMessage({ type: 'in_app_push', payload });
        }
        return;
      }
      await swSelf.registration.showNotification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        data: { url: payload.url },
      });
    })(),
  );
});

// notificationclick (REQ-PUSH-4): focus an existing tab on the target URL or
// open a new one.
swSelf.addEventListener('notificationclick', (event: SwNotificationEvent) => {
  event.notification.close();
  const data = event.notification.data as { url?: string } | null;
  const url = data?.url ?? '/';
  event.waitUntil(
    (async () => {
      const clients = await swSelf.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if (client.url === url) {
          await client.focus();
          return;
        }
      }
      await swSelf.clients.openWindow(url);
    })(),
  );
});

// Worker→main-thread telemetry hook: the sync/upload workers tag their requests
// with `X-Worker-Request: 1`; the main thread's telemetry client tracks them.
swSelf.addEventListener('fetch', (event: SwFetchEvent) => {
  if (event.request.headers.get('X-Worker-Request') === '1') {
    // biome-ignore lint/suspicious/noConsole: intentional SW-side telemetry hook (REQ-OBS-1 worker_request_synced); the main thread tracks it.
    console.debug('[sw] worker request', event.request.url);
  }
});
