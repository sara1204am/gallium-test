// @vitest-environment jsdom
/**
 * `<AlertForm>` RTL tests (MF-2, Modal Forms batch B).
 *
 * Strategy: mock the alert API; render the chrome-agnostic body inside
 * next-intl + a fresh QueryClient and assert Zod validation blocks an empty
 * submit, and a valid submit calls `createAlert` then `onDone`.
 *
 * Note: RecipientPicker is mocked to avoid complex UI interaction.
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

vi.mock('@/lib/api/alert', () => ({
  createAlert: vi.fn(),
}));

// RecipientPicker is complex UI — stub it to always provide one 'all' recipient.
vi.mock('@/components/alerts/RecipientPicker', () => ({
  RecipientPicker: ({ onChange }: { onChange: (v: unknown[]) => void }) => {
    // Call onChange on mount so the form has at least one recipient.
    const { useEffect } = require('react');
    useEffect(() => { onChange([{ type: 'all' }]); }, []);
    return <div data-testid="recipient-picker">RecipientPicker</div>;
  },
}));

import * as api from '@/lib/api/alert';
import { AlertForm } from './AlertForm';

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

describe('AlertForm', () => {
  it('blocks submit and shows validation when required fields are empty', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<AlertForm onDone={onDone} />);

    // No title/content filled — submit button should be present
    const submitBtn = screen.getByRole('button', { name: /create alert/i });
    await user.click(submitBtn);

    // createAlert must not have been called
    await waitFor(() => {
      expect(api.createAlert).not.toHaveBeenCalled();
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('calls onDirtyChange(true) when the user types in the title field', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    const onDirtyChange = vi.fn();
    renderForm(<AlertForm onDone={onDone} onDirtyChange={onDirtyChange} />);

    const titleInput = screen.getByRole('textbox', { name: /title/i });
    await user.type(titleInput, 'A');

    await waitFor(() => {
      expect(onDirtyChange).toHaveBeenCalledWith(true);
    });
  });

  it('calls createAlert and onDone on a valid submit', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.createAlert).mockResolvedValue({
      id: 'alert-1',
      title: 'Test',
      content: 'Hello',
      priority: 1,
      type: 1,
      scheduledAt: null,
      sent: false,
      createdAt: new Date().toISOString(),
      userId: 'u1',
      createdBy: { id: 'u1', firstName: null, lastName: null, email: null },
      alertUsers: [],
      recipients: [{ recipientType: 'all', recipientId: null }],
    });

    renderForm(<AlertForm onDone={onDone} />);

    // Fill title
    const titleInput = screen.getByRole('textbox', { name: /title/i });
    await user.type(titleInput, 'Test alert');

    // Fill content (textarea)
    const messageInput = screen.getByRole('textbox', { name: /message/i });
    await user.type(messageInput, 'Alert content');

    // Submit
    const submitBtn = screen.getByRole('button', { name: /create alert/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(api.createAlert).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Test alert', content: 'Alert content' }),
      );
    });

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledOnce();
    });
  });
});
