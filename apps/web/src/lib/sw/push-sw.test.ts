// PUSH-004 — SW push + notificationclick handler logic.
//
// `pnpm --filter @ga10/web test push-sw` matches this file. Covers the three AC
// branches: in-app delivery when a client is visible, system notification when
// none is, and focus-vs-open on notificationclick.
import { describe, expect, it, vi } from 'vitest';
import {
  type PushClient,
  type PushPayload,
  type PushScope,
  handleNotificationClick,
  handlePushPayload,
  parsePushPayload,
} from './push-handlers';

const payload: PushPayload = { title: 'T', body: 'B', url: '/notifications/1', tag: 'alert-1' };

function makeScope(clients: Partial<PushClient>[]) {
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const full = clients.map((c) => ({
    url: c.url ?? '/',
    visibilityState: c.visibilityState ?? 'hidden',
    focus: c.focus ?? vi.fn().mockResolvedValue(undefined),
    postMessage: c.postMessage ?? vi.fn(),
  })) as PushClient[];
  const scope: PushScope = {
    registration: { showNotification },
    clients: {
      matchAll: vi.fn().mockResolvedValue(full),
      openWindow,
    },
  };
  return { scope, showNotification, openWindow, full };
}

describe('handlePushPayload (PUSH-004)', () => {
  it('posts in_app_push to every client and shows NO notification when one is visible', async () => {
    const post = vi.fn();
    const { scope, showNotification } = makeScope([
      { visibilityState: 'visible', postMessage: post },
    ]);

    const res = await handlePushPayload(scope, payload);

    expect(res).toEqual({ delivered: 'in_app', clients: 1 });
    expect(post).toHaveBeenCalledWith({ type: 'in_app_push', payload });
    expect(showNotification).not.toHaveBeenCalled();
  });

  it('shows a system notification when no client is visible', async () => {
    const { scope, showNotification } = makeScope([{ visibilityState: 'hidden' }]);

    const res = await handlePushPayload(scope, payload);

    expect(res).toEqual({ delivered: 'notification' });
    expect(showNotification).toHaveBeenCalledWith('T', {
      body: 'B',
      tag: 'alert-1',
      data: { url: '/notifications/1' },
    });
  });
});

describe('handleNotificationClick (PUSH-004)', () => {
  it('focuses an existing tab already on the URL', async () => {
    const focus = vi.fn().mockResolvedValue(undefined);
    const { scope, openWindow } = makeScope([{ url: '/notifications/1', focus }]);

    const res = await handleNotificationClick(scope, '/notifications/1');

    expect(res).toEqual({ action: 'focused' });
    expect(focus).toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('opens a new window when no tab matches', async () => {
    const { scope, openWindow } = makeScope([{ url: '/other' }]);

    const res = await handleNotificationClick(scope, '/notifications/1');

    expect(res).toEqual({ action: 'opened' });
    expect(openWindow).toHaveBeenCalledWith('/notifications/1');
  });
});

describe('parsePushPayload (PUSH-004)', () => {
  it('returns the payload for valid JSON', () => {
    expect(parsePushPayload({ json: () => payload })).toEqual(payload);
  });
  it('returns null for null data, malformed JSON, or a non-payload shape', () => {
    expect(parsePushPayload(null)).toBeNull();
    expect(
      parsePushPayload({
        json: () => {
          throw new Error('bad');
        },
      }),
    ).toBeNull();
    expect(parsePushPayload({ json: () => ({ nope: true }) })).toBeNull();
  });
});
