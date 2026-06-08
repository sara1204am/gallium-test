// @vitest-environment jsdom
/**
 * ROLLOUT-002 — `<UpdateRequiredModal />`.
 *
 *  1. Not in the DOM until the SW posts `show_update_required`.
 *  2. On that message → alertdialog shown with a 30 s countdown.
 *  3. Countdown reaches 0 → messageSkipWaiting() is called (SKIP_WAITING),
 *     and the `controlling` listener path / fallback reload is wired.
 *  4. Clicking "Update now" calls messageSkipWaiting() immediately.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';

import { UpdateRequiredModal } from './UpdateRequiredModal';
import en from '../../messages/en.json';

// ─── Serwist mock ─────────────────────────────────────────────────────────────
const messageSkipWaiting = vi.fn();
const serwistListeners = new Map<string, () => void>();
const serwistMock = {
  messageSkipWaiting,
  addEventListener: (type: string, cb: () => void) => serwistListeners.set(type, cb),
  removeEventListener: (type: string) => serwistListeners.delete(type),
};
vi.mock('@serwist/next/react', () => ({
  useSerwist: () => ({ serwist: serwistMock }),
}));

// ─── navigator.serviceWorker stub (jsdom has none) ────────────────────────────
let swTarget: EventTarget;
function emitShowUpdateRequired() {
  swTarget.dispatchEvent(
    new MessageEvent('message', { data: { type: 'show_update_required' } }),
  );
}

function renderModal() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <UpdateRequiredModal />
    </NextIntlClientProvider>,
  );
}

describe('UpdateRequiredModal', () => {
  beforeEach(() => {
    messageSkipWaiting.mockClear();
    serwistListeners.clear();
    swTarget = new EventTarget();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: swTarget,
    });
    // Stub reload so the fallback timer doesn't blow up jsdom.
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: vi.fn() },
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders nothing until show_update_required is received', () => {
    renderModal();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows the blocking alertdialog with a 30 s countdown on the SW message', () => {
    renderModal();
    act(() => emitShowUpdateRequired());
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.textContent).toContain(en.pwa.updateRequired.title);
    // Countdown starts at 30.
    expect(dialog.textContent).toContain('30');
  });

  it('calls messageSkipWaiting when the countdown reaches 0', () => {
    vi.useFakeTimers();
    renderModal();
    act(() => emitShowUpdateRequired());
    // Advance 30 s of countdown ticks.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(messageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  it('calls messageSkipWaiting immediately when "Update now" is clicked', async () => {
    const user = userEvent.setup();
    renderModal();
    act(() => emitShowUpdateRequired());
    await user.click(screen.getByRole('button', { name: en.pwa.updateRequired.updateNow }));
    expect(messageSkipWaiting).toHaveBeenCalledTimes(1);
  });

  it('registers a controlling listener to reload after the SW takes over', () => {
    renderModal();
    expect(serwistListeners.has('controlling')).toBe(true);
  });
});
