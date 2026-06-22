// @vitest-environment jsdom
/**
 * `<FormModal>` RTL tests — the controlled (state-driven) sibling of `<RouteModal>`.
 *
 * Strategy: wrap in `NextIntlClientProvider` with the real `en` messages and
 * assert the controlled modal-shell behaviour:
 *  - hidden while `visible` is false; shown (focus trap + `role="dialog"` /
 *    `aria-modal`) while true
 *  - ESC / close button call `onClose` when not dirty
 *  - the dirty-guard intercepts close and only calls `onClose` after confirm
 *  - an optional static footer is rendered below the body
 *
 * Unlike `<RouteModal>`, `<FormModal>` is NOT coupled to the router, so there is
 * nothing from `next/navigation` to mock.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../messages/en.json';

import { FormModal } from './FormModal';

// Vitest runs with `globals: false`, so RTL's auto-cleanup is not wired.
afterEach(() => {
  cleanup();
});

beforeEach(() => {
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

describe('FormModal', () => {
  it('renders nothing while not visible', () => {
    renderModal(
      <FormModal visible={false} onClose={vi.fn()} titleKey="beneficiaries.modal.createTitle">
        <p>body</p>
      </FormModal>,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('body')).not.toBeInTheDocument();
  });

  it('renders a dialog with aria-modal and the translated title when visible', async () => {
    renderModal(
      <FormModal visible onClose={vi.fn()} titleKey="beneficiaries.modal.createTitle">
        <button type="button">field-button</button>
      </FormModal>,
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    // Title resolved through next-intl (not the raw key).
    expect(screen.getByText('Add beneficiary')).toBeInTheDocument();
    // The body content is rendered inside the dialog (focus trap scope).
    expect(screen.getByText('field-button')).toBeInTheDocument();
  });

  it('renders an optional static footer below the body', async () => {
    renderModal(
      <FormModal
        visible
        onClose={vi.fn()}
        titleKey="beneficiaries.modal.createTitle"
        footer={<button type="button">footer-action</button>}
      >
        <p>body</p>
      </FormModal>,
    );

    await screen.findByRole('dialog');
    expect(screen.getByText('footer-action')).toBeInTheDocument();
  });

  it('closes via ESC when not dirty (calls onClose)', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(
      <FormModal visible onClose={onClose} titleKey="beneficiaries.modal.createTitle">
        <p>body</p>
      </FormModal>,
    );

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('close button calls onClose when not dirty', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(
      <FormModal visible onClose={onClose} titleKey="beneficiaries.modal.createTitle">
        <p>body</p>
      </FormModal>,
    );

    await screen.findByRole('dialog');
    // PrimeReact renders the close control with an accessible name.
    const closeBtn = screen.getByRole('button', { name: /close/i });
    await user.click(closeBtn);

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('intercepts ESC with the dirty-guard and only closes after confirm', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(
      <FormModal visible onClose={onClose} titleKey="beneficiaries.modal.editTitle" isDirty>
        <p>dirty body</p>
      </FormModal>,
    );

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    // The guard appears; onClose has NOT been called yet.
    expect(await screen.findByText('Discard changes?')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Confirming the discard closes the modal.
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('dirty-guard "Keep editing" dismisses without closing', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(
      <FormModal visible onClose={onClose} titleKey="beneficiaries.modal.editTitle" isDirty>
        <p>dirty body</p>
      </FormModal>,
    );

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    await screen.findByText('Discard changes?');
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));

    await waitFor(() =>
      expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument(),
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});
