// @vitest-environment jsdom
/**
 * UX-004 — connectivity probe.
 *
 *  1. A 200 HEAD /api/health keeps `status='online'` and resets failures.
 *  2. Three consecutive failures (timeout/non-ok) flip `status='offline'`.
 *  3. `reconcileStatus` leaves `session_expired` untouched.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { probe, reconcileStatus } from './connectivity';
import { useConnectivityStore } from '@/store/connectivityStore';
import { useWsStore } from '@/store/wsStore';

describe('connectivity probe', () => {
  beforeEach(() => {
    useConnectivityStore.setState({
      status: 'online',
      lastTransition: null,
      healthFailures: 0,
      wsDisconnectedSince: null,
    });
    useWsStore.setState({ status: 'connected', lastMessage: null, wsDisconnectedSince: null });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps status online when HEAD /api/health returns 200', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true } as Response),
    );
    await probe();
    expect(useConnectivityStore.getState().status).toBe('online');
    expect(useConnectivityStore.getState().healthFailures).toBe(0);
  });

  it('flips to offline after 3 consecutive failed probes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError')),
    );
    await probe();
    expect(useConnectivityStore.getState().status).toBe('online'); // 1 failure
    await probe();
    expect(useConnectivityStore.getState().status).toBe('online'); // 2 failures
    await probe();
    expect(useConnectivityStore.getState().healthFailures).toBe(3);
    expect(useConnectivityStore.getState().status).toBe('offline');
    expect(useConnectivityStore.getState().lastTransition?.to).toBe('offline');
  });

  it('recovers to online once a probe succeeds again', async () => {
    useConnectivityStore.setState({ status: 'offline', healthFailures: 3 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true } as Response));
    await probe();
    expect(useConnectivityStore.getState().status).toBe('online');
  });

  it('marks unstable when the WS has been down past the threshold but HTTP is fine', () => {
    useWsStore.setState({ wsDisconnectedSince: Date.now() - 20_000 });
    reconcileStatus('ws_disconnected');
    expect(useConnectivityStore.getState().status).toBe('unstable');
  });

  it('does not override session_expired', () => {
    useConnectivityStore.setState({ status: 'session_expired' });
    reconcileStatus('probe_ok');
    expect(useConnectivityStore.getState().status).toBe('session_expired');
  });
});
