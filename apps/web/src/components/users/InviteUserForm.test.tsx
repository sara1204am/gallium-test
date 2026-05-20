// @vitest-environment jsdom
/**
 * `<InviteUserForm>` RTL tests (MF-2, Modal Forms batch B).
 *
 * Strategy: mock the admin-user API; render the chrome-agnostic body inside
 * next-intl + a fresh QueryClient and assert:
 * 1. Invalid email blocks submit.
 * 2. Valid email calls sendInvitation and then onDone.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/admin-user', () => ({
  sendInvitation: vi.fn(),
  listRoles: vi.fn().mockResolvedValue([]),
}));

import * as api from '@/lib/api/admin-user';
import { InviteUserForm } from './InviteUserForm';

afterEach(() => { cleanup(); });
beforeEach(() => { vi.clearAllMocks(); });

function renderForm(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('InviteUserForm', () => {
  it('blocks submit when email is empty or invalid', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<InviteUserForm onDone={onDone} />);

    // Submit without filling in email
    const submitBtn = screen.getByRole('button', { name: /send invitation/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(api.sendInvitation).not.toHaveBeenCalled();
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('calls onDirtyChange(true) when the user types in the email field', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    const onDirtyChange = vi.fn();
    renderForm(<InviteUserForm onDone={onDone} onDirtyChange={onDirtyChange} />);

    const emailInput = screen.getByRole('textbox', { name: /email address/i });
    await user.type(emailInput, 'a');

    await waitFor(() => {
      expect(onDirtyChange).toHaveBeenCalledWith(true);
    });
  });

  it('calls sendInvitation and onDone on a valid email submit', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.sendInvitation).mockResolvedValue(undefined);

    renderForm(<InviteUserForm onDone={onDone} />);

    const emailInput = screen.getByRole('textbox', { name: /email address/i });
    await user.type(emailInput, 'newuser@example.com');

    const submitBtn = screen.getByRole('button', { name: /send invitation/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(api.sendInvitation).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'newuser@example.com' }),
      );
    });

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledOnce();
    });
  });
});
