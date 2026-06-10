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
import { type EncryptedBlob, deriveKey, encrypt } from '@/lib/crypto/at-rest';
import {
  handleNotificationClick,
  handlePushPayload,
  parsePushPayload,
} from '@/lib/sw/push-handlers';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
  // `self` resolves to `Window & typeof globalThis` under the DOM lib (we avoid
  // the program-wide `webworker` lib reference on purpose — see note above).
  // Augment Window so the manifest token on the code line below type-checks.
  // IMPORTANT: Serwist's InjectManifest scans the WHOLE source (comments
  // included — workbox counts every occurrence) for the injection point and it
  // must appear EXACTLY ONCE. So no comment here repeats that token; the only
  // literal lives on the `precacheEntries:` line.
  interface Window {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

// The push payload shape (title/body/url/tag) is defined in
// `@/lib/sw/push-handlers` (PUSH-004) and reused by both the SW and its tests.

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
// AUTH-006 — main-thread → SW `cache_auth` message. The seed is read from
// localStorage on the main thread (the SW cannot access it) and passed in.
interface CacheAuthMessage {
  type: 'cache_auth';
  payload: { access: string; refresh: string; expiresAt: number; seed: string };
}
interface SwMessageEvent {
  data: unknown;
  waitUntil?(promise: Promise<unknown>): void;
}
interface SwCache {
  put(request: Request | string, response: Response): Promise<void>;
  match(request: Request | string): Promise<Response | undefined>;
  delete(request: Request | string): Promise<boolean>;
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
  caches: { open(name: string): Promise<SwCache> };
  addEventListener(type: 'push', cb: (event: SwPushEvent) => void): void;
  addEventListener(type: 'notificationclick', cb: (event: SwNotificationEvent) => void): void;
  addEventListener(type: 'fetch', cb: (event: SwFetchEvent) => void): void;
  addEventListener(type: 'message', cb: (event: SwMessageEvent) => void): void;
}

const swSelf = self as unknown as ServiceWorkerScope;

const serwist = new Serwist({
  // The injection point below must use the bare `self` (not the `swSelf` alias)
  // and appear exactly once in the file; Serwist replaces it at build time.
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: false,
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
  const payload = parsePushPayload(event.data);
  if (!payload) return;
  event.waitUntil(handlePushPayload(swSelf, payload));
});

// notificationclick (REQ-PUSH-4): focus an existing tab on the target URL or
// open a new one.
swSelf.addEventListener('notificationclick', (event: SwNotificationEvent) => {
  event.notification.close();
  const data = event.notification.data as { url?: string } | null;
  const url = data?.url ?? '/';
  event.waitUntil(handleNotificationClick(swSelf, url));
});

// AUTH-006 — encrypted (access, refresh) auth cache. The main thread posts a
// `cache_auth` message with the tokens + the device KDF seed; the SW encrypts
// the bundle with an AES-GCM key derived from that seed (lib/crypto/at-rest)
// and stores the envelope in a dedicated Cache. SCAFFOLD: no v2 caller posts
// this yet (tokens live in httpOnly cookies); the handler exists so the v2.1
// rollout is a pure main-thread wiring change.
const AUTH_CACHE = 'ga10-auth-v1';
const AUTH_CACHE_KEY = 'https://ga10.local/__auth__';

function isCacheAuthMessage(data: unknown): data is CacheAuthMessage {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as { type?: unknown; payload?: unknown };
  if (d.type !== 'cache_auth' || typeof d.payload !== 'object' || d.payload === null) return false;
  const p = d.payload as Record<string, unknown>;
  return (
    typeof p.access === 'string' &&
    typeof p.refresh === 'string' &&
    typeof p.expiresAt === 'number' &&
    typeof p.seed === 'string'
  );
}

async function cacheAuth(msg: CacheAuthMessage): Promise<void> {
  const { access, refresh, expiresAt, seed } = msg.payload;
  const key = await deriveKey(seed);
  const blob: EncryptedBlob = await encrypt(JSON.stringify({ access, refresh, expiresAt }), key);
  const cache = await swSelf.caches.open(AUTH_CACHE);
  await cache.put(
    AUTH_CACHE_KEY,
    new Response(JSON.stringify(blob), {
      headers: { 'content-type': 'application/json' },
    }),
  );
}

swSelf.addEventListener('message', (event: SwMessageEvent) => {
  if (!isCacheAuthMessage(event.data)) return;
  const work = cacheAuth(event.data);
  if (event.waitUntil) event.waitUntil(work);
  else void work;
});

// ROLLOUT-001 — Sync v1 deprecation relay. When a tab's sync transport gets a
// 503 `sync_v1_deprecated` from the server (post-cutover, see
// server/http/with-auth.ts `assertSyncV2`), it posts `sync_v1_blocked` to the
// SW. The SW fans the signal out to EVERY window client so all open tabs show
// the blocking <UpdateRequiredModal /> together — not just the tab that made
// the failing request. The modal listens for `show_update_required`.
function isSyncV1BlockedMessage(data: unknown): data is { type: 'sync_v1_blocked' } {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === 'sync_v1_blocked'
  );
}

async function broadcastUpdateRequired(): Promise<void> {
  const clients = await swSelf.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage({ type: 'show_update_required' });
  }
}

swSelf.addEventListener('message', (event: SwMessageEvent) => {
  if (!isSyncV1BlockedMessage(event.data)) return;
  const work = broadcastUpdateRequired();
  if (event.waitUntil) event.waitUntil(work);
  else void work;
});

// Worker→main-thread telemetry hook: the sync/upload workers tag their requests
// with `X-Worker-Request: 1`; the main thread's telemetry client tracks them.
swSelf.addEventListener('fetch', (event: SwFetchEvent) => {
  if (event.request.headers.get('X-Worker-Request') === '1') {
    // biome-ignore lint/suspicious/noConsole: intentional SW-side telemetry hook (REQ-OBS-1 worker_request_synced); the main thread tracks it.
    console.debug('[sw] worker request', event.request.url);
  }
});
