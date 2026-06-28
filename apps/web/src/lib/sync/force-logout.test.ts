// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth/session-channel', () => ({ postSessionEnded: vi.fn() }));

const wipeLocalData = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/sync/sync.client', () => ({ getSyncClient: () => ({ wipeLocalData }) }));

import {
  performForceLogout,
  installForceLogoutHandler,
  __resetForceLogout,
  FORCE_LOGOUT_EVENT,
} from './force-logout';
import { postSessionEnded } from '@/lib/auth/session-channel';
import { useWsStore } from '@/store/wsStore';

beforeEach(() => {
  vi.clearAllMocks();
  __resetForceLogout();
  // jsdom location is not assignable by default; stub a setter-friendly object.
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { href: '' },
  });
});

afterEach(() => {
  __resetForceLogout();
});

describe('performForceLogout', () => {
  it('wipes local data, broadcasts and redirects to /login', async () => {
    await performForceLogout();
    expect(wipeLocalData).toHaveBeenCalledOnce();
    expect(postSessionEnded).toHaveBeenCalledWith('force_logout');
    expect(window.location.href).toBe('/login?reason=force_logout');
  });

  it('does not broadcast when broadcast=false', async () => {
    await performForceLogout(false);
    expect(postSessionEnded).not.toHaveBeenCalled();
    expect(window.location.href).toBe('/login?reason=force_logout');
  });

  it('is idempotent — a second call is a no-op', async () => {
    await performForceLogout();
    wipeLocalData.mockClear();
    await performForceLogout();
    expect(wipeLocalData).not.toHaveBeenCalled();
  });
});

describe('installForceLogoutHandler', () => {
  it('triggers a logout when a force_logout frame is published, and unsubscribes', async () => {
    const unsub = installForceLogoutHandler();
    useWsStore.setState({ lastMessage: { event: FORCE_LOGOUT_EVENT, payload: null } });
    // performForceLogout dynamically imports sync.client + awaits the wipe;
    // poll until the redirect lands (or time out).
    for (let i = 0; i < 50 && window.location.href === ''; i += 1) {
      await new Promise((r) => setTimeout(r, 1));
    }
    expect(window.location.href).toBe('/login?reason=force_logout');
    expect(typeof unsub).toBe('function');
    unsub();
  });

  it('ignores non-force_logout frames', async () => {
    installForceLogoutHandler();
    useWsStore.setState({ lastMessage: { event: 'other', payload: null } });
    await Promise.resolve();
    expect(window.location.href).toBe('');
  });
});
