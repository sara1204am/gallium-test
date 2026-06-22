---
name: serwist-pwa
description: @serwist/next v9 PWA for Next.js 15. Use when configuring the service worker, precaching the app shell, picking a caching strategy (CacheFirst/NetworkFirst/StaleWhileRevalidate), wiring background sync, push notifications, or app update flow. Covers the project structure: apps/web/src/app/sw.ts + next.config.js wrappers.
license: MIT
metadata:
  author: serwist
  version: "9.0"
---

# Serwist (PWA for Next.js 15)

The project uses `@serwist/next@9.0.0` to compile `src/app/sw.ts` into a service worker shipped at `/sw.js`.

## When to Use

- Add a new route to the precache.
- Apply a different caching strategy to a subpath.
- Wire background sync (replay pending Dexie mutations).
- Handle push notifications (web-push payload).
- Show "new version available" and prompt reload.

## Build Configuration (already in repo)

```js
// apps/web/next.config.js
const withSerwist = require('@serwist/next').default({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  reloadOnOnline: true,
  cacheOnNavigation: true,
  disable: process.env.NODE_ENV === 'development',
})
module.exports = withSerwist(nextConfig)
```

In dev, the SW is disabled to avoid stale-cache headaches.

## Service Worker Skeleton

```ts
// apps/web/src/app/sw.ts
import { defaultCache } from '@serwist/next/worker'
import { Serwist, CacheFirst, NetworkFirst, StaleWhileRevalidate, ExpirationPlugin } from 'serwist'
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist'

declare global { interface WorkerGlobalScope extends SerwistGlobalConfig { __SW_MANIFEST: (PrecacheEntry | string)[] | undefined } }
declare const self: ServiceWorkerGlobalScope & typeof globalThis

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Default: app shell + RSC payloads
    ...defaultCache,
    // Custom: MinIO/S3 file previews
    {
      matcher: ({ url }) => url.pathname.startsWith('/api/files/preview'),
      handler: new CacheFirst({ cacheName: 'file-previews', plugins: [new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 7 * 24 * 60 * 60 })] }),
    },
    // Custom: i18n messages (rarely change)
    {
      matcher: ({ url }) => url.pathname.startsWith('/api/i18n/'),
      handler: new StaleWhileRevalidate({ cacheName: 'i18n' }),
    },
  ],
})

serwist.addEventListeners()
```

## Strategy Cheat Sheet

| Pattern | Use for |
|---|---|
| **CacheFirst** | Static assets, images, fonts, file previews |
| **NetworkFirst** | API GETs that should be fresh if possible |
| **StaleWhileRevalidate** | i18n, config, anything that changes slowly |
| **NetworkOnly** | Mutations (POST/PUT/DELETE) — never cache |
| **CacheOnly** | Precached app shell assets |

## Background Sync

Pair with Dexie for offline mutations:

```ts
// inside sw.ts
self.addEventListener('sync', (event: any) => {
  if (event.tag === 'replay-mutations') {
    event.waitUntil(replayPending()) // delegates to your client
  }
})
```

Register from a client component when the mutation enqueues:

```ts
const reg = await navigator.serviceWorker.ready
await (reg as any).sync.register('replay-mutations')
```

## Push (web-push)

The project uses `web-push` server-side. The SW handler is:

```ts
self.addEventListener('push', (event) => {
  const data = event.data!.json()
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icon-192.png',
      badge: '/badge-72.png',
      data: { url: data.url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(event.notification.data.url))
})
```

## App Update Flow

```tsx
'use client'
import { useEffect, useState } from 'react'

export function UpdatePrompt() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
  useEffect(() => {
    navigator.serviceWorker?.addEventListener('controllerchange', () => location.reload())
    navigator.serviceWorker?.getRegistration().then((reg) => {
      reg?.addEventListener('updatefound', () => {
        const sw = reg.installing
        sw?.addEventListener('statechange', () => sw.state === 'installed' && navigator.serviceWorker.controller && setWaiting(sw))
      })
    })
  }, [])
  if (!waiting) return null
  return <button onClick={() => waiting.postMessage({ type: 'SKIP_WAITING' })}>Update</button>
}
```

## Anti-Patterns

1. **Caching POST/PUT/DELETE** — never; always NetworkOnly.
2. **Precaching user-specific data** — precache only the shell + static assets.
3. **Caching the SW itself** — exclude `/sw.js` and `/workbox-*.js` from runtime caches.
4. **`skipWaiting: false` in dev** — but accept it in prod for prompt UX.
5. **Long-lived `CacheFirst` for HTML** — use `NetworkFirst` for navigations; you want the latest app shell.

## Reference

- https://serwist.pages.dev
- https://developer.chrome.com/docs/workbox (strategies)
- Project: `apps/web/src/app/sw.ts`, `apps/web/next.config.js`
