// PUSH-004 — service-worker push + notificationclick handler logic.
//
// Extracted from sw.ts so the branching can be unit-tested without booting the
// full Serwist runtime. sw.ts wires these into the actual `push` /
// `notificationclick` events; the SW scope is injected so the functions stay
// environment-agnostic (and testable with a fake scope).
//
// Behaviour (REQ-PUSH-3 / REQ-PUSH-4):
//   - push with a visible client → postMessage({type:'in_app_push'}) to every
//     client; do NOT show a system notification.
//   - push with no visible client → showNotification(...).
//   - notificationclick → focus an open tab on the URL, else openWindow(url).

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface PushClient {
  url: string;
  visibilityState: string;
  focus(): Promise<unknown>;
  postMessage(message: unknown): void;
}

export interface PushScope {
  registration: {
    showNotification(title: string, options?: Record<string, unknown>): Promise<void>;
  };
  clients: {
    matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<PushClient[]>;
    openWindow(url: string): Promise<unknown>;
  };
}

/**
 * Resolve a push payload into either in-app delivery (a visible client is
 * present) or a system notification. Returns a discriminated result so callers
 * and tests can assert the chosen branch.
 */
export async function handlePushPayload(
  scope: PushScope,
  payload: PushPayload,
): Promise<{ delivered: 'in_app'; clients: number } | { delivered: 'notification' }> {
  const clients = await scope.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const visible = clients.some((c) => c.visibilityState === 'visible');
  if (visible) {
    for (const client of clients) {
      client.postMessage({ type: 'in_app_push', payload });
    }
    return { delivered: 'in_app', clients: clients.length };
  }
  await scope.registration.showNotification(payload.title, {
    body: payload.body,
    tag: payload.tag,
    data: { url: payload.url },
  });
  return { delivered: 'notification' };
}

/** Focus an existing tab already on `url`, or open a new window otherwise. */
export async function handleNotificationClick(
  scope: PushScope,
  url: string,
): Promise<{ action: 'focused' } | { action: 'opened' }> {
  const clients = await scope.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    if (client.url === url) {
      await client.focus();
      return { action: 'focused' };
    }
  }
  await scope.clients.openWindow(url);
  return { action: 'opened' };
}

/** Safely parse a push event's JSON payload; returns null on malformed data. */
export function parsePushPayload(data: { json(): unknown } | null): PushPayload | null {
  if (!data) return null;
  try {
    const raw = data.json();
    if (
      typeof raw === 'object' &&
      raw !== null &&
      typeof (raw as PushPayload).title === 'string'
    ) {
      return raw as PushPayload;
    }
    return null;
  } catch {
    return null;
  }
}
