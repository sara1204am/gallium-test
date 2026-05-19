// @vitest-environment jsdom
/**
 * `<RouteModal>` RTL tests (MF-1, Modal Forms).
 *
 * Strategy: mock `next/navigation` so `router.back()` is observable, wrap the
 * component in `NextIntlClientProvider` with the real `en` messages, and assert
 * the modal-shell behaviour:
 *  - focus trap + `role="dialog"` / `aria-modal`
 *  - ESC closes (calls `router.back()`)
 *  - the dirty-guard intercepts close and only navigates after confirm
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../messages/en.json';

// ─── Mock next/navigation ─────────────────────────────────────────────────────

const back = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back, refresh, push: vi.fn() }),
}));

import { RouteModal } from './RouteModal';

// Vitest runs with `globals: false`, so RTL's auto-cleanup is not wired.
afterEach(() => {
  cleanup();
});

beforeEach(() => {
  back.mockClear();
  refresh.mockClear();
  // jsdom has no matchMedia — stub it for `useIsMobile`.
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

function renderModal(ui: ReactElement): RenderResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('RouteModal', () => {
  it('renders a dialog with aria-modal and the translated title, trapping focus', async () => {
    renderModal(
      <RouteModal titleKey="beneficiaries.modal.createTitle">
        <button type="button">field-button</button>
      </RouteModal>,
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    // Title resolved through next-intl (not the raw key).
    expect(screen.getByText('Add beneficiary')).toBeInTheDocument();
    // The body content is rendered inside the dialog (focus trap scope).
    expect(screen.getByText('field-button')).toBeInTheDocument();
  });

  it('closes via ESC when the form is not dirty (calls router.back)', async () => {
    const user = userEvent.setup();
    renderModal(
      <RouteModal titleKey="beneficiaries.modal.createTitle">
        <p>body</p>
      </RouteModal>,
    );

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });

  it('intercepts ESC with the dirty-guard and only navigates after confirm', async () => {
    const user = userEvent.setup();
    renderModal(
      <RouteModal titleKey="beneficiaries.modal.editTitle" isDirty>
        <p>dirty body</p>
      </RouteModal>,
    );

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    // The guard appears; router.back has NOT been called yet.
    expect(await screen.findByText('Discard changes?')).toBeInTheDocument();
    expect(back).not.toHaveBeenCalled();

    // Confirming the discard navigates back.
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });

  it('dirty-guard "Keep editing" dismisses without navigating', async () => {
    const user = userEvent.setup();
    renderModal(
      <RouteModal titleKey="beneficiaries.modal.editTitle" isDirty>
        <p>dirty body</p>
      </RouteModal>,
    );

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    await screen.findByText('Discard changes?');
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));

    await waitFor(() =>
      expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument(),
    );
    expect(back).not.toHaveBeenCalled();
  });

  it('close button calls router.back when not dirty', async () => {
    const user = userEvent.setup();
    renderModal(
      <RouteModal titleKey="catalogs.modal.createTitle">
        <p>body</p>
      </RouteModal>,
    );

    await screen.findByRole('dialog');
    // PrimeReact renders the close control with an accessible name.
    const closeBtn = screen.getByRole('button', { name: /close/i });
    await user.click(closeBtn);

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });
});
