// @vitest-environment jsdom
/**
 * `refresh-client` — silent-refresh interceptor (AUTH-005 / AUTH-008).
 *
 * The key behaviour under test is the THREE-way outcome of a refresh, because a
 * transient network failure must never be mistaken for a dead session:
 *  1. refreshOnce → 'rotated' when /api/auth/refresh answers OK.
 *  2. refreshOnce → 'rejected' when it answers non-OK.
 *  3. refreshOnce → 'network' when the request throws (offline).
 *  4. authedFetch retries once on 'rotated'.
 *  5. authedFetch evicts (notifySessionExpired) only on 'rejected'.
 *  6. authedFetch throws network_error WITHOUT evicting on 'network'.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { notifySessionExpired } = vi.hoisted(() => ({ notifySessionExpired: vi.fn() }));
vi.mock('@/lib/auth/session-expired', () => ({
  notifySessionExpired,
  SESSION_EXPIRED_EVENT: 'ga10:session_expired',
}));
// Avoid pulling the sync worker bundle when the session is torn down.
vi.mock('@/lib/sync/sync.client', () => ({
  getSyncClient: () => ({ stop: vi.fn().mockResolvedValue(undefined) }),
}));

import { authedFetch, refreshOnce, __resetRefreshClient } from './refresh-client';
import { call } from '@/lib/api/client';

function mockFetch(impl: (input: RequestInfo | URL) => Promise<Response> | Response) {
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(impl(input))));
}

const ok = (status = 200) => new Response(null, { status });

beforeEach(() => {
  __resetRefreshClient();
  notifySessionExpired.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('refreshOnce — tri-state outcome', () => {
  it('returns "rotated" when the refresh endpoint answers OK', async () => {
    mockFetch(() => ok(200));
    await expect(refreshOnce()).resolves.toBe('rotated');
  });

  it('returns "rejected" when the refresh endpoint answers non-OK', async () => {
    mockFetch(() => ok(401));
    await expect(refreshOnce()).resolves.toBe('rejected');
  });

  it('returns "network" when the refresh request throws', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(refreshOnce()).resolves.toBe('network');
  });

  it('coalesces concurrent callers onto a single in-flight refresh', async () => {
    const spy = vi.fn(() => Promise.resolve(ok(200)));
    vi.stubGlobal('fetch', spy);
    const [a, b, c] = await Promise.all([refreshOnce(), refreshOnce(), refreshOnce()]);
    expect([a, b, c]).toEqual(['rotated', 'rotated', 'rotated']);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('authedFetch — eviction policy', () => {
  it('retries the original request once after a "rotated" refresh', async () => {
    let firstCall = true;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/refresh')) return Promise.resolve(ok(200));
        // First /data hit → 401, replay → 200.
        if (firstCall) {
          firstCall = false;
          return Promise.resolve(ok(401));
        }
        return Promise.resolve(new Response('payload', { status: 200 }));
      }),
    );

    const res = await authedFetch('/api/data');
    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toBe('payload');
    expect(notifySessionExpired).not.toHaveBeenCalled();
  });

  it('evicts (notifySessionExpired) when the refresh is "rejected"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(String(input).includes('/api/auth/refresh') ? ok(401) : ok(401)),
      ),
    );
    await expect(authedFetch('/api/data')).rejects.toThrow('session_expired');
    expect(notifySessionExpired).toHaveBeenCalledTimes(1);
  });

  it('does NOT evict on a "network" refresh failure — throws network_error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes('/api/auth/refresh')) {
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return Promise.resolve(ok(401));
      }),
    );
    await expect(authedFetch('/api/data')).rejects.toThrow('network_error');
    expect(notifySessionExpired).not.toHaveBeenCalled();
  });
});

describe('unified single-flight — call() + authedFetch share one refresh', () => {
  it('fires only ONE /api/auth/refresh when both paths 401 concurrently', async () => {
    // Block the refresh so both 401s land while it is still in flight, proving
    // the data-layer (`authedFetch`) and the generic API client (`call`) share
    // the same `refreshing` promise rather than each owning a private copy.
    let resolveRefresh: (r: Response) => void = () => {};
    let refreshHits = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/refresh')) {
          refreshHits += 1;
          return new Promise<Response>((r) => {
            resolveRefresh = r;
          });
        }
        // Every data request first sees a 401, then 200 after rotation.
        return Promise.resolve(ok(refreshHits === 0 ? 401 : 200));
      }),
    );

    const viaAuthedFetch = authedFetch('/api/data');
    const viaCall = call('/api/data');
    // Let both original requests resolve to 401 and queue onto refreshOnce.
    await Promise.resolve();
    await Promise.resolve();
    resolveRefresh(ok(200));

    const [resp] = await Promise.all([viaAuthedFetch, viaCall]);
    expect(resp.status).toBe(200);
    expect(refreshHits).toBe(1);
  });
});
