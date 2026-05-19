// @vitest-environment jsdom
/**
 * `<ModalFormShell>` RTL tests (MF-1, Modal Forms).
 *
 * Strategy: mock `next/navigation` so `router.back()` / `router.refresh()` are
 * observable; wrap in next-intl with English messages. Assert:
 * 1. The shell renders `<RouteModal>` with the correct titleKey.
 * 2. `onDone` from the render-prop calls `router.back()` + `router.refresh()`.
 * 3. `onDirtyChange(true)` wires the dirty-guard in `<RouteModal>`.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../messages/en.json';

// ─── Mock next/navigation ─────────────────────────────────────────────────────

const back = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back, refresh, push: vi.fn() }),
}));

import { ModalFormShell } from './ModalFormShell';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  back.mockClear();
  refresh.mockClear();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

function renderShell(ui: ReactNode) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(<>{ui}</>, { wrapper: Wrapper });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ModalFormShell', () => {
  it('renders a dialog with the translated title', async () => {
    renderShell(
      <ModalFormShell titleKey="offices.modal.createTitle">
        {() => <p>form body</p>}
      </ModalFormShell>,
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Add office')).toBeInTheDocument();
    expect(screen.getByText('form body')).toBeInTheDocument();
  });

  it('onDone from the render-prop calls router.back() and router.refresh()', async () => {
    let capturedOnDone: (() => void) | null = null;

    renderShell(
      <ModalFormShell titleKey="offices.modal.createTitle">
        {({ onDone }) => {
          capturedOnDone = onDone;
          return <p>body</p>;
        }}
      </ModalFormShell>,
    );

    await screen.findByRole('dialog');
    expect(capturedOnDone).not.toBeNull();

    capturedOnDone!();

    expect(back).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('onDirtyChange(true) wires the dirty-guard — ESC triggers confirm dialog', async () => {
    const user = userEvent.setup();

    // Use a child component so onDirtyChange is called in a useEffect, not during render.
    const { useEffect } = await import('react');
    function DirtyBody({ onDirtyChange }: { onDirtyChange: (v: boolean) => void }) {
      useEffect(() => { onDirtyChange(true); }, [onDirtyChange]);
      return <p>dirty body</p>;
    }

    renderShell(
      <ModalFormShell titleKey="offices.modal.editTitle">
        {({ onDirtyChange }) => <DirtyBody onDirtyChange={onDirtyChange} />}
      </ModalFormShell>,
    );

    await screen.findByRole('dialog');

    // Wait for the dirty flag to propagate.
    await waitFor(() => expect(screen.getByText('dirty body')).toBeInTheDocument());

    await user.keyboard('{Escape}');

    // The dirty-guard confirm dialog should appear.
    expect(await screen.findByText('Discard changes?')).toBeInTheDocument();
    // router.back should NOT have been called yet.
    expect(back).not.toHaveBeenCalled();
  });

  it('confirms discard and navigates when dirty-guard is accepted', async () => {
    const user = userEvent.setup();

    const { useEffect } = await import('react');
    function DirtyBody({ onDirtyChange }: { onDirtyChange: (v: boolean) => void }) {
      useEffect(() => { onDirtyChange(true); }, [onDirtyChange]);
      return <p>dirty body</p>;
    }

    renderShell(
      <ModalFormShell titleKey="offices.modal.editTitle">
        {({ onDirtyChange }) => <DirtyBody onDirtyChange={onDirtyChange} />}
      </ModalFormShell>,
    );

    await screen.findByRole('dialog');
    await waitFor(() => expect(screen.getByText('dirty body')).toBeInTheDocument());

    await user.keyboard('{Escape}');
    await screen.findByText('Discard changes?');

    await user.click(screen.getByRole('button', { name: 'Discard changes' }));

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });
});
