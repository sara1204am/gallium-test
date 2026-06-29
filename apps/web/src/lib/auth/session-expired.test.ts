// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth/session-channel', () => ({ postSessionEnded: vi.fn() }));

import {
  notifySessionExpired,
  markSessionExpiredLocal,
  clearSessionExpired,
  SESSION_EXPIRED_EVENT,
} from './session-expired';
import { postSessionEnded } from '@/lib/auth/session-channel';
import { useConnectivityStore } from '@/store/connectivityStore';

beforeEach(() => {
  vi.clearAllMocks();
  useConnectivityStore.getState().set({ status: 'online', healthFailures: 0 });
});

afterEach(() => {
  useConnectivityStore.getState().set({ status: 'online', healthFailures: 0 });
});

describe('markSessionExpiredLocal', () => {
  it('flips the store and fires the local event without broadcasting', () => {
    const listener = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, listener);
    markSessionExpiredLocal();
    expect(useConnectivityStore.getState().status).toBe('session_expired');
    expect(listener).toHaveBeenCalledOnce();
    expect(postSessionEnded).not.toHaveBeenCalled();
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
  });
});

describe('notifySessionExpired', () => {
  it('flips the store and broadcasts the cross-tab reason', () => {
    notifySessionExpired();
    expect(useConnectivityStore.getState().status).toBe('session_expired');
    expect(postSessionEnded).toHaveBeenCalledWith('session_expired');
  });

  it('forwards a custom reason to the channel', () => {
    notifySessionExpired('idle');
    expect(postSessionEnded).toHaveBeenCalledWith('idle');
  });
});

describe('clearSessionExpired', () => {
  it('resets a session_expired status back to online', () => {
    useConnectivityStore.getState().set({ status: 'session_expired' });
    clearSessionExpired();
    expect(useConnectivityStore.getState().status).toBe('online');
  });

  it('is a no-op when the status is not session_expired', () => {
    useConnectivityStore.getState().set({ status: 'offline' });
    clearSessionExpired();
    expect(useConnectivityStore.getState().status).toBe('offline');
  });
});
