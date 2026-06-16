// @vitest-environment jsdom
/**
 * AUTH-006 — `<IdleWarningModal />`.
 *
 * While the modal is open the idle hook is paused, so the modal's own countdown
 * is the SOLE authority:
 *  1. Renders nothing when `open=false`.
 *  2. Shows the countdown when open.
 *  3. Countdown reaching 0 fires `onSignOut` exactly once (the auto-logout).
 *  4. "Stay signed in" calls `onStay`; "Sign out now" calls `onSignOut`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';

import { IdleWarningModal } from './IdleWarningModal';
import en from '../../messages/en.json';

function renderModal(props: Partial<React.ComponentProps<typeof IdleWarningModal>> = {}) {
  const onStay = props.onStay ?? vi.fn();
  const onSignOut = props.onSignOut ?? vi.fn();
  const utils = render(
    <NextIntlClientProvider locale="en" messages={en}>
      <IdleWarningModal open warningSec={props.warningSec ?? 3} onStay={onStay} onSignOut={onSignOut} />
    </NextIntlClientProvider>,
  );
  return { ...utils, onStay, onSignOut };
}

describe('IdleWarningModal', () => {
  beforeEach(() => {
    cleanup();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders nothing when closed', () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <IdleWarningModal open={false} warningSec={3} onStay={vi.fn()} onSignOut={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the warning title when open', () => {
    renderModal();
    expect(screen.getByText(en.auth.idle.warningTitle)).toBeTruthy();
  });

  it('fires onSignOut exactly once when the countdown elapses', () => {
    vi.useFakeTimers();
    const onSignOut = vi.fn();
    renderModal({ warningSec: 3, onSignOut });
    // 3 ticks to reach 0, plus a couple extra to prove it only fires once.
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('calls onStay when "Stay signed in" is clicked', async () => {
    const user = userEvent.setup();
    const { onStay } = renderModal();
    await user.click(screen.getByRole('button', { name: en.auth.idle.stay }));
    expect(onStay).toHaveBeenCalledTimes(1);
  });

  it('calls onSignOut when "Sign out now" is clicked', async () => {
    const user = userEvent.setup();
    const { onSignOut } = renderModal();
    await user.click(screen.getByRole('button', { name: en.auth.idle.signOutNow }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
