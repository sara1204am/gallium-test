// @vitest-environment jsdom
/**
 * `useWebSocket` — main WS transport, auth hardening (AUTH-008).
 *
 * Covers the refresh-or-evict guards that stop the dead-session reconnect loop:
 *  1. A fresh token connects normally (no refresh).
 *  2. An expired token (age > TTL) skips the socket and drives a single
 *     coalesced refresh instead of opening a doomed connection.
 *  3. That refresh 'rejected' → notifySessionExpired (eviction).
 *  4. That refresh 'rotated' → reconnects with the fresh token.
 *  5. A `session_expired` connectivity status stops connect() entirely.
 *  6. A 4401 close drives refresh-or-evict rather than a blind reconnect.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

const { refreshOnce } = vi.hoisted(() => ({ refreshOnce: vi.fn() }));
const { notifySessionExpired } = vi.hoisted(() => ({ notifySessionExpired: vi.fn() }));
const { jwtAgeSec, readAccessTokenCookie } = vi.hoisted(() => ({
  jwtAgeSec: vi.fn(),
  readAccessTokenCookie: vi.fn(),
}));
vi.mock('@/lib/auth/refresh-client', () => ({ refreshOnce }));
vi.mock('@/lib/auth/session-expired', () => ({ notifySessionExpired }));
vi.mock('@/lib/auth/access-token', () => ({ jwtAgeSec, readAccessTokenCookie }));

import { useWebSocket } from './useWebSocket';
import { useConnectivityStore } from '@/store/connectivityStore';

type Listener<E> = (event: E) => void;

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  onopen: Listener<Event> | null = null;
  onclose: Listener<CloseEvent> | null = null;
  onerror: Listener<Event> | null = null;
  onmessage: Listener<MessageEvent> | null = null;
  close = vi.fn();
  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
  triggerOpen() { this.onopen?.(new Event('open')); }
  triggerClose(code = 1006) { this.onclose?.({ code } as CloseEvent); }
}

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  FakeWebSocket.instances = [];
  refreshOnce.mockReset();
  notifySessionExpired.mockReset();
  jwtAgeSec.mockReset();
  readAccessTokenCookie.mockReset().mockReturnValue('header.payload.sig');
  vi.stubGlobal('WebSocket', FakeWebSocket as unknown as typeof WebSocket);
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))));
  vi.stubEnv('NEXT_PUBLIC_WS_URL', 'ws://example.test/ws');
  useConnectivityStore.getState().set({ status: 'online' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('useWebSocket — auth-hardened connect', () => {
  it('connects normally with a fresh token (no refresh)', () => {
    jwtAgeSec.mockReturnValue(10);
    renderHook(() => useWebSocket());
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(refreshOnce).not.toHaveBeenCalled();
  });

  it('skips the socket on an expired token and drives a single refresh', async () => {
    jwtAgeSec.mockReturnValue(901); // > 900s TTL
    refreshOnce.mockResolvedValue('network'); // stay disconnected, retry later
    renderHook(() => useWebSocket());
    // No socket opened — the worker would only 4401 it.
    expect(FakeWebSocket.instances).toHaveLength(0);
    await flush();
    expect(refreshOnce).toHaveBeenCalledTimes(1);
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('evicts when the expired-token refresh is rejected', async () => {
    jwtAgeSec.mockReturnValue(901);
    refreshOnce.mockResolvedValue('rejected');
    renderHook(() => useWebSocket());
    await flush();
    expect(notifySessionExpired).toHaveBeenCalledTimes(1);
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('reconnects with the fresh token when the refresh rotates', async () => {
    // First read (initial connect) is expired; after rotation the cookie is fresh.
    jwtAgeSec.mockReturnValueOnce(901).mockReturnValue(5);
    refreshOnce.mockResolvedValue('rotated');
    renderHook(() => useWebSocket());
    expect(FakeWebSocket.instances).toHaveLength(0);
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(notifySessionExpired).not.toHaveBeenCalled();
  });

  it('does not connect while the session is already expired', () => {
    useConnectivityStore.getState().set({ status: 'session_expired' });
    jwtAgeSec.mockReturnValue(5);
    renderHook(() => useWebSocket());
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(refreshOnce).not.toHaveBeenCalled();
  });

  it('drives refresh-or-evict on a 4401 close instead of a blind reconnect', async () => {
    jwtAgeSec.mockReturnValue(5);
    refreshOnce.mockResolvedValue('rejected');
    renderHook(() => useWebSocket());
    expect(FakeWebSocket.instances).toHaveLength(1);
    act(() => FakeWebSocket.instances[0]!.triggerClose(4401));
    await flush();
    expect(refreshOnce).toHaveBeenCalledTimes(1);
    expect(notifySessionExpired).toHaveBeenCalledTimes(1);
  });
});
