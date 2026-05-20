// @vitest-environment jsdom
/**
 * `useUnsavedChangesGuard` unit tests (GA10 TASK 1 — full-page fallback guard).
 *
 * Asserts:
 *  1. `beforeunload` is attached when dirty and removed when clean.
 *  2. The `beforeunload` handler calls `preventDefault`.
 *  3. `history.pushState` and `history.replaceState` are patched while dirty
 *     and cancel when `window.confirm` returns false; pass through when true.
 *  4. The patches are reverted on cleanup (when dirty flips to false).
 *  5. `popstate` re-pushes the original form URL and prompts the user.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';

import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  // Each test starts on the same URL so popstate logic is deterministic.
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
    const original = window.history.pushState.bind(window.history);
    const spy = vi.fn(original);
    window.history.pushState = spy;

    renderHook(() => useUnsavedChangesGuard(true, { confirmMessage: 'leave?' }));

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    // After mount, pushState has been patched. Calling it must prompt and bail.
    window.history.pushState(null, '', '/other');

    expect(confirmSpy).toHaveBeenCalledWith('leave?');
    expect(spy).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/forms/abc/edit');
  });

  it('allows history.pushState when confirm() returns true', () => {
    const original = window.history.pushState.bind(window.history);
    const spy = vi.fn(original);
    window.history.pushState = spy;

    renderHook(() => useUnsavedChangesGuard(true));

    vi.spyOn(window, 'confirm').mockReturnValue(true);

    window.history.pushState(null, '', '/other');

    expect(spy).toHaveBeenCalledWith(null, '', '/other');
    expect(window.location.pathname).toBe('/other');
  });

  it('cancels history.replaceState when confirm() returns false', () => {
    const original = window.history.replaceState.bind(window.history);
    const spy = vi.fn(original);
    window.history.replaceState = spy;

    renderHook(() => useUnsavedChangesGuard(true));

    vi.spyOn(window, 'confirm').mockReturnValue(false);

    window.history.replaceState(null, '', '/replaced');

    expect(spy).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/forms/abc/edit');
  });

  it('restores original pushState / replaceState when dirty flips false', () => {
    const originalPush = window.history.pushState;
    const originalReplace = window.history.replaceState;

    const { rerender } = renderHook(
      ({ dirty }: { dirty: boolean }) => useUnsavedChangesGuard(dirty),
      { initialProps: { dirty: true } },
    );

    // While dirty, the patches have replaced the native methods.
    expect(window.history.pushState).not.toBe(originalPush);
    expect(window.history.replaceState).not.toBe(originalReplace);

    rerender({ dirty: false });

    expect(window.history.pushState).toBe(originalPush);
    expect(window.history.replaceState).toBe(originalReplace);
  });

  it('prompts on popstate and stays on the form URL when declined', () => {
    renderHook(() => useUnsavedChangesGuard(true, { confirmMessage: 'leave?' }));

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    // Simulate the browser navigating away (popstate) before our handler fires.
    // The handler should re-push the form URL via the *original* pushState.
    window.history.replaceState(null, '', '/previous');
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(confirmSpy).toHaveBeenCalledWith('leave?');
    expect(window.location.pathname).toBe('/forms/abc/edit');
  });

  it('does nothing when not dirty', () => {
    const originalPush = window.history.pushState;

    renderHook(() => useUnsavedChangesGuard(false));

    const confirmSpy = vi.spyOn(window, 'confirm');

    // pushState was never patched, so calling it must not prompt.
    expect(window.history.pushState).toBe(originalPush);

    window.history.pushState(null, '', '/other');
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
