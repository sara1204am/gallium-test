---
name: web-push
description: web-push v3.6 for PWA push notifications in apps/worker. Use when subscribing a user to push (VAPID), sending a push from a worker job, handling the push event in serwist, decrypting the payload, or managing opt-out. The project pairs web-push server with @serwist/next SW.
license: MIT
metadata:
  author: web-push
  version: "3.0"
---

# web-push

The project has `web-push@3.6.7` in `apps/worker`. Pairs with the `serwist-pwa` skill on the SW side.

## When to Use

- Subscribe a user to push (one-time, after login).
- Send a push from a worker job (notification fan-out).
- Update VAPID keys (key rotation).
- Audit/clean inactive subscriptions (TTL).

## VAPID Keys (one-time setup)

```bash
npx web-push generate-vapid-keys
```

Store in `.env`:

```bash
NEXT_PUBLIC_VAPID_PUBLIC_KEY=BPdMq...     # safe to expose
VAPID_PRIVATE_KEY=ABC123...               # server-only
VAPID_SUBJECT=mailto:admin@example.com
```

The public key goes to the browser; the private key stays on the server.

## Subscribe (client)

```ts
// apps/web/src/lib/push.ts
export async function subscribeToPush() {
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
  })
  await fetch('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub), headers: { 'content-type': 'application/json' } })
}
```

Server stores the subscription in DB (`pushSubscription` table) keyed by user.

## Send (server)

```ts
// apps/worker/src/jobs/push.job.ts
import webpush from 'web-push'

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT!,
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!,
)

export async function sendPush(sub: PushSubscription, payload: object) {
  try {
    await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 60 * 60 * 24 })
  } catch (err: any) {
    if (err.statusCode === 404 || err.statusCode === 410) {
      // Subscription is gone — mark inactive
      await db.pushSubscription.update({ where: { endpoint: sub.endpoint }, data: { active: false } })
    } else {
      throw err
    }
  }
}
```

## SW Handler (see serwist-pwa skill)

```ts
// apps/web/src/app/sw.ts
self.addEventListener('push', (event) => {
  const data = event.data!.json()
  event.waitUntil(
    self.registration.showNotification(data.title, { body: data.body, icon: '/icon-192.png', data: { url: data.url } }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(event.notification.data.url))
})
```

## TTL

- `TTL: 60 * 60 * 24` (24h) — push is delivered within a day even if the device is offline.
- Push services deduplicate: same endpoint + payload = single delivery.

## Hygiene

- Mark subscriptions `inactive` on 404/410.
- Re-validate on a cron (every 30 days) — send a test push, mark inactive if it fails.
- Respect `userVisibleOnly: true` (required by Chrome since 2018).

## Anti-Patterns

1. **Storing the private key in `NEXT_PUBLIC_*`** — only the public key.
2. **No `userVisibleOnly: true`** — Chrome blocks the subscription.
3. **No 404/410 handling** — subscriptions pile up forever in the DB.
4. **Sending PII in the push payload** — push services can see it. Use opaque IDs and fetch details on click.
5. **Forgetting `VAPID_SUBJECT`** — required by some push services; use `mailto:` URL.

## Reference

- https://github.com/web-push-libs/web-push
- https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- Project: `apps/worker/src/jobs/push.job.ts`, `apps/web/src/lib/push.ts`
