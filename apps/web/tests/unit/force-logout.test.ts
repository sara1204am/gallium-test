// @vitest-environment jsdom
//
// AUTH-007 — WS force_logout handler (wipe + redirect).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const wipeLocalData = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/sync/sync.client', () => ({
  getSyncClient: () => ({ wipeLocalData }),
}));

import {
  FORCE_LOGOUT_EVENT,
  __resetForceLogout,
  installForceLogoutHandler,
} from '@/lib/sync/force-logout';
import { useWsStore } from '@/store/wsStore';

let assigned = '';

beforeEach(() => {
  vi.clearAllMocks();
  __resetForceLogout();
  assigned = '';
  useWsStore.setState({ status: 'connected', lastMessage: null, wsDisconnectedSince: null });
  // jsdom forbids assigning window.location.href; redefine with a setter spy.
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      set href(v: string) {
        assigned = v;
      },
      get href() {
        return assigned;
      },
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('installForceLogoutHandler', () => {
  it('wipes local data and redirects to /login?reason=force_logout on a force_logout frame', async () => {
    const unsub = installForceLogoutHandler();

    useWsStore.getState().set({ lastMessage: { event: FORCE_LOGOUT_EVENT, payload: {} } });
    // allow the async wipe + redirect microtasks to settle
    await vi.waitFor(() => expect(assigned).toBe('/login?reason=force_logout'));

    expect(wipeLocalData).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('ignores non-force_logout frames', async () => {
    const unsub = installForceLogoutHandler();
    useWsStore.getState().set({ lastMessage: { event: 'notification', payload: {} } });
    await Promise.resolve();
    expect(wipeLocalData).not.toHaveBeenCalled();
    expect(assigned).toBe('');
    unsub();
  });

  it('handles a single frame only once (guard)', async () => {
    const unsub = installForceLogoutHandler();
    useWsStore.getState().set({ lastMessage: { event: FORCE_LOGOUT_EVENT, payload: { n: 1 } } });
    await vi.waitFor(() => expect(wipeLocalData).toHaveBeenCalledTimes(1));
    // A second frame after the guard latched must not wipe again.
    useWsStore.getState().set({ lastMessage: { event: FORCE_LOGOUT_EVENT, payload: { n: 2 } } });
    await Promise.resolve();
    expect(wipeLocalData).toHaveBeenCalledTimes(1);
    unsub();
  });
});
