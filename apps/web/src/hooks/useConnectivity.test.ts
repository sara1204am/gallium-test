// @vitest-environment jsdom
/**
 * UX-001 — `useConnectivity()` re-renders when the worker writes a status
 * change into `connectivityStore`, and surfaces the `syncStore` counters.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

import { useConnectivity } from './useConnectivity';
import { useConnectivityStore } from '@/store/connectivityStore';
import { useSyncStore } from '@/store/syncStore';

describe('useConnectivity', () => {
  beforeEach(() => {
    useConnectivityStore.setState({
      status: 'online',
      lastTransition: null,
      healthFailures: 0,
      wsDisconnectedSince: null,
    });
    useSyncStore.getState().reset();
  });

  afterEach(() => cleanup());

  it('re-renders with the new status when the store transitions to offline', () => {
    const { result } = renderHook(() => useConnectivity());
    expect(result.current.status).toBe('online');
    expect(result.current.isOnline).toBe(true);

    act(() => {
      useConnectivityStore.getState().set({ status: 'offline' });
    });

    expect(result.current.status).toBe('offline');
    expect(result.current.isOnline).toBe(false);
  });

  it('treats session_expired as not online', () => {
    const { result } = renderHook(() => useConnectivity());
    act(() => {
      useConnectivityStore.getState().set({ status: 'session_expired' });
    });
    expect(result.current.isOnline).toBe(false);
  });

  it('surfaces pending/dead counters from the sync store', () => {
    const { result } = renderHook(() => useConnectivity());
    expect(result.current.pendingCount).toBe(0);

    act(() => {
      useSyncStore.getState().applyEvent({ type: 'op_enqueued', opId: 'a' });
      useSyncStore.getState().applyEvent({ type: 'op_enqueued', opId: 'b' });
      useSyncStore.getState().applyEvent({ type: 'op_dead', opId: 'a' });
    });

    expect(result.current.pendingCount).toBe(2);
    expect(result.current.deadCount).toBe(1);
  });

  it('reflects an authoritative pending_count event', () => {
    const { result } = renderHook(() => useConnectivity());
    act(() => {
      useSyncStore.getState().applyEvent({ type: 'pending_count', count: 7 });
    });
    expect(result.current.pendingCount).toBe(7);
  });
});
