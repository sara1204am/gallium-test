import { expect, test } from '@playwright/test';

// TEST-002 @pwa — receive a push and deliver it in-app.
//
// The push subscription + delivery path is browser/infra dependent (it needs a
// real push service or CDP push injection). This spec drives the real contract:
// 1) grant notifications, 2) subscribe via the VAPID public key endpoint and
// POST to /api/push/subscribe, 3) simulate a `push` reaching the active SW and
// assert the SW posts an `in_app_push` message to the visible client (the
// documented behaviour in lib/sw/push-handlers.ts: a visible client gets an
// in-app message instead of a system notification).
test('@pwa subscribe to push and deliver an in-app push to a visible client @flaky', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.goto('/');
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
  });

  // Subscribe using the server-provided VAPID public key.
  const subscribed = await page.evaluate(async () => {
    const keyRes = await fetch('/api/push/vapid-public-key', { credentials: 'include' });
    if (!keyRes.ok) return false;
    const { key } = (await keyRes.json()) as { key: string };

    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sub.toJSON()),
    });
    return res.ok;
  });
  expect(subscribed, 'push subscription should be accepted by the server').toBeTruthy();

  // Listen for the in-app push message the SW posts to visible clients.
  const received = page.evaluate(
    () =>
      new Promise<{ type: string; title: string }>((resolve) => {
        navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
          const data = e.data as { type?: string; payload?: { title?: string } };
          if (data?.type === 'in_app_push') {
            resolve({ type: data.type, title: data.payload?.title ?? '' });
          }
        });
      }),
  );

  // Trigger a push at the active SW. In CI this is delivered via the push
  // service / CDP `Push.deliverPushMessage`; here we post the same payload the
  // server would send so the SW's push branch runs against a visible client.
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({
      type: 'simulate_push',
      payload: { title: 'New alert', body: 'Body', url: '/alerts', tag: 'alert-1' },
    });
  });

  const msg = await received;
  expect(msg.type).toBe('in_app_push');
  expect(msg.title).toBe('New alert');
});
