// @vitest-environment jsdom
/**
 * `useUnsavedChangesGuard` unit tests (GA10 TASK 1 — full-page fallback guard).
 *
 * Asserts:
 *  1. `beforeunload` is attached when dirty and removed when clean.
 *  2. The `beforeunload` handler calls `preventDefault`.
 *  3. `history.pushState` / `history.replaceState` are patched while dirty
 *     and cancel when `confirm` returns false; pass through when true.
 *  4. Patches are reverted on cleanup.
 *  5. A sentinel history entry is pushed on arm; popstate prompts and either
 *     re-pushes the sentinel (decline) or tears down + back() (accept).
 *  6. Cleanup pops the sentinel when still parked on it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

const SENTINEL_MARKER = '__ga10UnsavedGuardSentinel';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  window.history.replaceState(null, '', '/forms/abc/edit');
});

describe('useUnsavedChangesGuard', () => {
  it('attaches beforeunload while dirty and detaches when clean', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');

    const { rerender, unmount } = renderHook(
      ({ dirty }: { dirty: boolean }) => useUnsavedChangesGuard(dirty),
      { initialProps: { dirty: true } },
    );

    expect(add.mock.calls.some(([type]) => type === 'beforeunload')).toBe(true);

    rerender({ dirty: false });
    expect(remove.mock.calls.some(([type]) => type === 'beforeunload')).toBe(true);

    unmount();
  });

  it('beforeunload handler calls preventDefault', () => {
    let handler: ((e: BeforeUnloadEvent) => void) | null = null;
    vi.spyOn(window, 'addEventListener').mockImplementation(
      (type: string, listener: EventListenerOrEventListenerObject) => {
        if (type === 'beforeunload') {
          handler = listener as (e: BeforeUnloadEvent) => void;
        }
      },
    );

    renderHook(() => useUnsavedChangesGuard(true));

    expect(handler).not.toBeNull();
    const event = {
      preventDefault: vi.fn(),
      returnValue: undefined as unknown as string,
    } as unknown as BeforeUnloadEvent;
    handler!(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.returnValue).toBe('');
  });

  it('cancels history.pushState when confirm() returns false', () => {
    const spy = vi.spyOn(window.history, 'pushState');

    renderHook(() => useUnsavedChangesGuard(true, { confirmMessage: 'leave?' }));

    // The hook itself pushed the sentinel once via the captured original —
    // start counting user calls from here.
    const sentinelCalls = spy.mock.calls.length;

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    window.history.pushState(null, '', '/other');

    expect(confirmSpy).toHaveBeenCalledWith('leave?');
    // Decline → no additional pushState call beyond the sentinel.
    expect(spy.mock.calls.length).toBe(sentinelCalls);
    expect(window.location.pathname).toBe('/forms/abc/edit');
  });

  it('allows history.pushState when confirm() returns true', () => {
    const spy = vi.spyOn(window.history, 'pushState');

    renderHook(() => useUnsavedChangesGuard(true));

    const before = spy.mock.calls.length;

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    window.history.pushState(null, '', '/other');

    expect(spy.mock.calls.length).toBe(before + 1);
    expect(window.location.pathname).toBe('/other');
  });

  it('cancels history.replaceState when confirm() returns false', () => {
    renderHook(() => useUnsavedChangesGuard(true));

    vi.spyOn(window, 'confirm').mockReturnValue(false);

    window.history.replaceState(null, '', '/replaced');

    expect(window.location.pathname).toBe('/forms/abc/edit');
  });

  it('restores original pushState / replaceState when dirty flips false', () => {
    const originalPush = window.history.pushState;
    const originalReplace = window.history.replaceState;

    const { rerender } = renderHook(
      ({ dirty }: { dirty: boolean }) => useUnsavedChangesGuard(dirty),
      { initialProps: { dirty: true } },
    );

    expect(window.history.pushState).not.toBe(originalPush);
    expect(window.history.replaceState).not.toBe(originalReplace);

    rerender({ dirty: false });

    expect(window.history.pushState).toBe(originalPush);
    expect(window.history.replaceState).toBe(originalReplace);
  });

  it('plants a sentinel history entry when arming', () => {
    expect(isSentinel(window.history.state)).toBe(false);
    renderHook(() => useUnsavedChangesGuard(true));
    expect(isSentinel(window.history.state)).toBe(true);
    expect(window.location.pathname).toBe('/forms/abc/edit');
  });

  it('on popstate decline, re-plants the sentinel', () => {
    // Spy on the platform `pushState` BEFORE the hook arms so we count every
    // sentinel push (the hook's internal calls use the captured original).
    const pushSpy = vi.spyOn(window.history, 'pushState');

    renderHook(() => useUnsavedChangesGuard(true, { confirmMessage: 'leave?' }));

    // Mount planted the sentinel once.
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(isSentinel(pushSpy.mock.calls[0]?.[0])).toBe(true);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(confirmSpy).toHaveBeenCalledWith('leave?');
    // The decline branch re-pushes the sentinel.
    expect(pushSpy).toHaveBeenCalledTimes(2);
    expect(isSentinel(pushSpy.mock.calls[1]?.[0])).toBe(true);
    expect(window.location.pathname).toBe('/forms/abc/edit');
  });

  it('on popstate accept, restores history and lets back through', () => {
    renderHook(() => useUnsavedChangesGuard(true));

    const originalPushAfterMount = window.history.pushState;
    // The patch is in place while dirty.
    expect(originalPushAfterMount).not.toBe(Object.getPrototypeOf(window.history).pushState);

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(backSpy).toHaveBeenCalled();
    // History methods restored before the back() call so it isn't re-prompted.
    expect(window.history.pushState).toBe(Object.getPrototypeOf(window.history).pushState);
  });

  it('cleanup pops the sentinel when still parked on it', () => {
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

    const { rerender } = renderHook(
      ({ dirty }: { dirty: boolean }) => useUnsavedChangesGuard(dirty),
      { initialProps: { dirty: true } },
    );

    // We're parked on the sentinel right after mount.
    expect(isSentinel(window.history.state)).toBe(true);

    rerender({ dirty: false });
    expect(backSpy).toHaveBeenCalled();
  });

  it('does nothing when not dirty', () => {
    const originalPush = window.history.pushState;

    renderHook(() => useUnsavedChangesGuard(false));

    const confirmSpy = vi.spyOn(window, 'confirm');

    expect(window.history.pushState).toBe(originalPush);
    expect(isSentinel(window.history.state)).toBe(false);

    window.history.pushState(null, '', '/other');
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});

function isSentinel(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    SENTINEL_MARKER in state &&
    (state as Record<string, unknown>)[SENTINEL_MARKER] === true
  );
}
