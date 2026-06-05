// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStaleRefetch } from './useStaleRefetch';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
}

const KEY = ['stale-test'];

describe('useStaleRefetch', () => {
  it('stays false while no fetch is in flight', () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useStaleRefetch(KEY, 500), { wrapper });
    expect(result.current).toBe(false);
  });

  it('flips to true only after the threshold while a fetch is active', async () => {
    const { client, wrapper } = makeWrapper();

    let resolveFetch: (v: string) => void = () => {};
    const fetchFn = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const { result } = renderHook(
      () => {
        useQuery({ queryKey: KEY, queryFn: fetchFn });
        return useStaleRefetch(KEY, 500);
      },
      { wrapper },
    );

    // Fetch is in flight but threshold not yet reached.
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(result.current).toBe(false);

    // Cross the threshold while still fetching → stale.
    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(result.current).toBe(true);

    // Resolve the fetch → no longer stale. Drive React with real timers so the
    // query subscription flush settles, then assert.
    vi.useRealTimers();
    await act(async () => {
      resolveFetch('done');
      await client.getQueryCache().find({ queryKey: KEY })?.promise;
    });
    await waitFor(() => expect(result.current).toBe(false));
  });

  it('never flips true for a fetch that resolves before the threshold', async () => {
    const { client, wrapper } = makeWrapper();
    const fetchFn = vi.fn(async () => 'fast');

    const { result } = renderHook(
      () => {
        useQuery({ queryKey: KEY, queryFn: fetchFn });
        return useStaleRefetch(KEY, 500);
      },
      { wrapper },
    );

    await act(async () => {
      await client.getQueryCache().find({ queryKey: KEY })?.promise;
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(false);
  });
});
