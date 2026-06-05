// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useInfiniteScrollSentinel,
  type UseInfiniteScrollSentinelOptions,
} from './useInfiniteScrollSentinel';

type IOCallback = (entries: Array<{ isIntersecting: boolean }>) => void;

let lastCallback: IOCallback | null = null;
let observedNode: Element | null = null;
const disconnect = vi.fn();

class MockIntersectionObserver {
  constructor(cb: IOCallback) {
    lastCallback = cb;
  }
  observe(node: Element) {
    observedNode = node;
  }
  disconnect() {
    disconnect();
  }
  unobserve() {}
  takeRecords() {
    return [];
  }
}

function trigger(isIntersecting: boolean) {
  lastCallback?.([{ isIntersecting }]);
}

/**
 * Mount the hook with the sentinel ref pre-attached to a real node. Assigning
 * `ref.current` during the render body guarantees the node is present before
 * the effect (which sets up the observer) runs.
 */
function mountWithNode(opts: Omit<UseInfiniteScrollSentinelOptions, 'onLoadMore'> & { onLoadMore: () => void }) {
  const node = document.createElement('div');
  const utils = renderHook(() => {
    const hook = useInfiniteScrollSentinel(opts);
    hook.sentinelRef.current = node;
    return hook;
  });
  return { ...utils, node };
}

beforeEach(() => {
  lastCallback = null;
  observedNode = null;
  disconnect.mockClear();
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useInfiniteScrollSentinel', () => {
  it('observes the sentinel node and exposes the ref', () => {
    const onLoadMore = vi.fn();
    const { result, node } = mountWithNode({ hasMore: true, isFetching: false, onLoadMore });
    expect(result.current.sentinelRef.current).toBe(node);
    expect(observedNode).toBe(node);
    expect(lastCallback).toBeTypeOf('function');
  });

  it('calls onLoadMore when intersecting AND hasMore AND not fetching', () => {
    const onLoadMore = vi.fn();
    mountWithNode({ hasMore: true, isFetching: false, onLoadMore });
    trigger(true);
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onLoadMore when hasMore is false', () => {
    const onLoadMore = vi.fn();
    mountWithNode({ hasMore: false, isFetching: false, onLoadMore });
    trigger(true);
    expect(onLoadMore).not.toHaveBeenCalled();
  });

  it('does NOT call onLoadMore while fetching', () => {
    const onLoadMore = vi.fn();
    mountWithNode({ hasMore: true, isFetching: true, onLoadMore });
    trigger(true);
    expect(onLoadMore).not.toHaveBeenCalled();
  });

  it('does NOT call onLoadMore when the sentinel is not intersecting', () => {
    const onLoadMore = vi.fn();
    mountWithNode({ hasMore: true, isFetching: false, onLoadMore });
    trigger(false);
    expect(onLoadMore).not.toHaveBeenCalled();
  });

  it('disconnects the observer on unmount', () => {
    const onLoadMore = vi.fn();
    const { unmount } = mountWithNode({ hasMore: true, isFetching: false, onLoadMore });
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it('is a no-op when IntersectionObserver is unavailable (SSR guard)', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const onLoadMore = vi.fn();
    expect(() => mountWithNode({ hasMore: true, isFetching: false, onLoadMore })).not.toThrow();
  });
});
