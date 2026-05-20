// @vitest-environment jsdom
/**
 * `<ContactFormModal>` RTL tests.
 *
 * Mirrors the `RouteModal` test strategy: mock `next/navigation` so
 * `router.back()` is observable, wrap the component in
 * `NextIntlClientProvider` with the real `en` messages, and assert the
 * discard-changes guard on the address-book modal shell.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../messages/en.json';

// ─── Mock next/navigation ─────────────────────────────────────────────────────

const back = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back, refresh: vi.fn(), push: vi.fn() }),
}));

import { ContactFormModal } from './ContactFormModal';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  back.mockClear();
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

describe('ContactFormModal', () => {
  it('renders a dialog with the supplied title and exposes onDirtyChange to children', async () => {
    renderModal(
      <ContactFormModal title="New contact">
        {({ onDirtyChange }) => (
          <button type="button" onClick={() => onDirtyChange(true)}>
            mark-dirty
          </button>
        )}
      </ContactFormModal>,
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('New contact')).toBeInTheDocument();
    expect(screen.getByText('mark-dirty')).toBeInTheDocument();
  });

  it('closes via ESC when the body has not signalled dirty', async () => {
    const user = userEvent.setup();
    renderModal(
      <ContactFormModal title="New contact">
        {() => <p>clean body</p>}
      </ContactFormModal>,
    );

    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });

  it('intercepts ESC with the discard-guard when dirty, and only navigates on confirm', async () => {
    const user = userEvent.setup();
    renderModal(
      <ContactFormModal title="Edit contact">
        {({ onDirtyChange }) => (
          <button type="button" onClick={() => onDirtyChange(true)}>
            mark-dirty
          </button>
        )}
      </ContactFormModal>,
    );

    await screen.findByRole('dialog');
    // Make the body dirty.
    await user.click(screen.getByRole('button', { name: 'mark-dirty' }));

    await user.keyboard('{Escape}');

    expect(await screen.findByText('Discard changes?')).toBeInTheDocument();
    expect(back).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });

  it('discard-guard "Keep editing" dismisses without navigating', async () => {
    const user = userEvent.setup();
    renderModal(
      <ContactFormModal title="Edit contact">
        {({ onDirtyChange }) => (
          <button type="button" onClick={() => onDirtyChange(true)}>
            mark-dirty
          </button>
        )}
      </ContactFormModal>,
    );

    await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: 'mark-dirty' }));
    await user.keyboard('{Escape}');

    await screen.findByText('Discard changes?');
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));

    await waitFor(() =>
      expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument(),
    );
    expect(back).not.toHaveBeenCalled();
  });
});
