// @vitest-environment jsdom
//
// AUTH-005 — silent-refresh interceptor (authedFetch).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the sync client so pauseSyncQueue() resolves without a real worker.
const stop = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/sync/sync.client', () => ({
  getSyncClient: () => ({ stop }),
}));

import {
  __resetRefreshClient,
  SESSION_EXPIRED_EVENT,
  authedFetch,
  refreshOnce,
} from '@/lib/auth/refresh-client';
import { useConnectivityStore } from '@/store/connectivityStore';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  __resetRefreshClient();
  useConnectivityStore.setState({ status: 'online' });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function resp(status: number): Response {
  return new Response(status === 204 ? null : JSON.stringify({ ok: status < 400 }), { status });
}

describe('authedFetch — silent refresh on 401', () => {
  it('refreshes and retries the original request on a 401, returning the retry', async () => {
    fetchMock
      .mockResolvedValueOnce(resp(401)) // original
      .mockResolvedValueOnce(resp(200)) // /api/auth/refresh
      .mockResolvedValueOnce(resp(200)); // retry

    const res = await authedFetch('/api/data');

    expect(res.status).toBe(200);
    // original + refresh + retry = 3
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/auth/refresh');
  });

  it('passes through a non-401 response without refreshing', async () => {
    fetchMock.mockResolvedValueOnce(resp(200));
    const res = await authedFetch('/api/data');
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('authedFetch — refresh failure', () => {
  it('dispatches session_expired, flips connectivity, pauses sync, and throws', async () => {
    fetchMock
      .mockResolvedValueOnce(resp(401)) // original
      .mockResolvedValueOnce(resp(401)); // refresh fails

    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);

    await expect(authedFetch('/api/data')).rejects.toThrow('session_expired');

    expect(useConnectivityStore.getState().status).toBe('session_expired');
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  });
});

describe('refreshOnce — single-flight coalescing', () => {
  it('issues only one /api/auth/refresh for concurrent callers', async () => {
    let resolveRefresh: (r: Response) => void = () => {};
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((r) => {
          resolveRefresh = r;
        }),
    );

    const a = refreshOnce();
    const b = refreshOnce();
    resolveRefresh(resp(200));
    const [ra, rb] = await Promise.all([a, b]);

    // AUTH-008: refreshOnce returns the tri-state outcome, not a boolean.
    expect(ra).toBe('rotated');
    expect(rb).toBe('rotated');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
