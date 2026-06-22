// @vitest-environment jsdom
/**
 * `<FormModalShell>` RTL tests — the controlled (state-driven) sibling of
 * `<ModalFormShell>`.
 *
 * Strategy: wrap in next-intl with English messages. Assert:
 * 1. The shell renders `<FormModal>` with the correct titleKey.
 * 2. `onDone` from the render-prop calls `onClose` (it clears dirty + closes;
 *    unlike the route shell it does NOT refresh — bodies refresh themselves).
 * 3. `onDirtyChange(true)` wires the dirty-guard in `<FormModal>`.
 * 4. With a `formId`, a static footer (Cancel + Submit) is rendered; Cancel
 *    calls `onClose` and the Submit button targets the form via `form=`.
 *
 * `<FormModalShell>` is not coupled to the router, so there is nothing from
 * `next/navigation` to mock.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../messages/en.json';

import { FormModalShell } from './FormModalShell';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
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

describe('FormModalShell', () => {
  it('renders a dialog with the translated title', async () => {
    renderShell(
      <FormModalShell visible onClose={vi.fn()} titleKey="beneficiaries.modal.createTitle">
        {() => <p>form body</p>}
      </FormModalShell>,
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Add beneficiary')).toBeInTheDocument();
    expect(screen.getByText('form body')).toBeInTheDocument();
  });

  it('renders nothing while not visible', () => {
    renderShell(
      <FormModalShell visible={false} onClose={vi.fn()} titleKey="beneficiaries.modal.createTitle">
        {() => <p>form body</p>}
      </FormModalShell>,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('form body')).not.toBeInTheDocument();
  });

  it('onDone from the render-prop calls onClose', async () => {
    const onClose = vi.fn();
    let capturedOnDone: (() => void) | null = null;

    renderShell(
      <FormModalShell visible onClose={onClose} titleKey="beneficiaries.modal.createTitle">
        {({ onDone }) => {
          capturedOnDone = onDone;
          return <p>body</p>;
        }}
      </FormModalShell>,
    );

    await screen.findByRole('dialog');
    expect(capturedOnDone).not.toBeNull();

    capturedOnDone!();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('onDirtyChange(true) wires the dirty-guard — ESC triggers confirm dialog', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    // Use a child component so onDirtyChange is called in a useEffect, not during render.
    const { useEffect } = await import('react');
    function DirtyBody({ onDirtyChange }: { onDirtyChange: (v: boolean) => void }) {
      useEffect(() => {
        onDirtyChange(true);
      }, [onDirtyChange]);
      return <p>dirty body</p>;
    }

    renderShell(
      <FormModalShell visible onClose={onClose} titleKey="beneficiaries.modal.editTitle">
        {({ onDirtyChange }) => <DirtyBody onDirtyChange={onDirtyChange} />}
      </FormModalShell>,
    );

    await screen.findByRole('dialog');
    await waitFor(() => expect(screen.getByText('dirty body')).toBeInTheDocument());

    await user.keyboard('{Escape}');

    // The dirty-guard confirm dialog should appear; onClose not called yet.
    expect(await screen.findByText('Discard changes?')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('with a formId, renders a footer whose Submit targets the form and Cancel closes', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    renderShell(
      <FormModalShell
        visible
        onClose={onClose}
        titleKey="beneficiaries.modal.createTitle"
        formId="test-form"
        submitLabelKey="common.save"
      >
        {({ formId }) => (
          <form id={formId}>
            <p>body</p>
          </form>
        )}
      </FormModalShell>,
    );

    await screen.findByRole('dialog');

    // Submit button targets the body form by id (so it can live outside the form).
    const submit = screen.getByRole('button', { name: 'Save' });
    expect(submit).toHaveAttribute('type', 'submit');
    expect(submit).toHaveAttribute('form', 'test-form');

    // Cancel closes the modal directly.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
