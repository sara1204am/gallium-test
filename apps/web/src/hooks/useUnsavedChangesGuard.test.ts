// @vitest-environment jsdom
/**
 * `useUnsavedChangesGuard` unit tests (GA10 TASK 1 — full-page fallback guard).
 *
 * Asserts:
 *  1. `beforeunload` is attached when dirty and removed when clean.
 *  2. The `beforeunload` handler calls `preventDefault` (browser prompt).
 *  3. The capture-phase document click listener cancels in-app navigation
 *     when `window.confirm` returns false, and lets it through on true.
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
  window.history.replaceState(null, '', '/');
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

    // Flip dirty → false. Effect cleanup removes the listener.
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

  it('cancels in-app navigation when confirm() returns false', () => {
    renderHook(() => useUnsavedChangesGuard(true, { confirmMessage: 'leave?' }));

    const anchor = document.createElement('a');
    anchor.href = '/other';
    document.body.appendChild(anchor);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    const prevent = vi.spyOn(event, 'preventDefault');
    const stop = vi.spyOn(event, 'stopPropagation');
    anchor.dispatchEvent(event);

    expect(confirmSpy).toHaveBeenCalledWith('leave?');
    expect(prevent).toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();

    document.body.removeChild(anchor);
  });

  it('allows in-app navigation when confirm() returns true', () => {
    renderHook(() => useUnsavedChangesGuard(true));

    const anchor = document.createElement('a');
    anchor.href = '/other';
    document.body.appendChild(anchor);

    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    const prevent = vi.spyOn(event, 'preventDefault');
    anchor.dispatchEvent(event);

    expect(prevent).not.toHaveBeenCalled();

    document.body.removeChild(anchor);
  });

  it('does nothing when not dirty', () => {
    renderHook(() => useUnsavedChangesGuard(false));

    const anchor = document.createElement('a');
    anchor.href = '/other';
    document.body.appendChild(anchor);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    const prevent = vi.spyOn(event, 'preventDefault');
    anchor.dispatchEvent(event);

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(prevent).not.toHaveBeenCalled();

    document.body.removeChild(anchor);
  });
});
