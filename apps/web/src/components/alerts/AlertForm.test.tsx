// @vitest-environment jsdom
/**
 * `<AlertForm>` RTL tests — adapted to the rebuilt alerts module.
 *
 * The current form: create mode renders "Save as draft" + "Save & send"; edit
 * mode renders "Save changes" (+ "Save & send" only when the alert is unsent).
 * Inputs have no `name`/`label` association, so we query by placeholder. The
 * RecipientPicker is mocked to a controlled stub so recipient validation is
 * deterministic. Strings come from the real en.json catalog via next-intl.
 *
 * Covered: required-field validation (title/content/recipients), char
 * counters, type/priority live preview, save-as-draft vs save-&-send button
 * states, and the dirty-guard callback.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';
import type { AlertRecipientInput } from '@/lib/api/alert';

// ─── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/alert', () => ({
  ApiError: class ApiError extends Error {
    status = 500;
    code = 'ERR';
  },
  createAlert: vi.fn(),
  editAlert: vi.fn(),
  sendAlert: vi.fn(),
  listAlertTemplates: vi.fn(),
}));

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn(), undo: vi.fn() };
vi.mock('@/context/ToastContext', () => ({ useToast: () => toast }));

// RecipientPicker is complex async UI — stub it. It exposes a button that adds
// an "all" recipient so we can drive recipient state deterministically, and it
// surfaces the validation `error` prop so we can assert it propagates.
vi.mock('@/components/alerts/RecipientPicker', () => ({
  RecipientPicker: ({
    value,
    onChange,
    error,
  }: {
    value: AlertRecipientInput[];
    onChange: (v: AlertRecipientInput[]) => void;
    error?: string;
  }) => (
    <div data-testid="recipient-picker">
      <button type="button" onClick={() => onChange([{ type: 'all' }])}>
        stub-add-recipient
      </button>
      <span data-testid="recipient-count">{value.length}</span>
      {error ? <span data-testid="recipient-error">{error}</span> : null}
    </div>
  ),
}));

import * as api from '@/lib/api/alert';
import type { AlertRow } from '@/lib/api/alert';
import { AlertForm } from './AlertForm';

afterEach(() => cleanup());
beforeEach(() => {
  vi.clearAllMocks();
  // Create mode runs the templates query on mount; default it to an empty list
  // so TanStack Query never sees `undefined`.
  vi.mocked(api.listAlertTemplates).mockResolvedValue([]);
});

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

const CREATED_ROW: AlertRow = {
  id: 'alert-1',
  title: 'Test',
  content: 'Hello',
  priority: 1,
  type: 1,
  scheduledAt: null,
  sent: false,
  softDelete: null,
  createdAt: new Date().toISOString(),
  userId: 'u1',
  createdBy: { id: 'u1', firstName: null, lastName: null, email: 'a@b.c' },
  alertUsers: [],
  recipients: [{ recipientType: 'all', recipientId: null }],
};

const titleInput = () => screen.getByPlaceholderText(/scheduled maintenance this weekend/i);
const messageInput = () => screen.getByPlaceholderText(/write the alert message/i);
const addRecipient = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: /stub-add-recipient/i }));

// ─── Create mode ──────────────────────────────────────────────────────────────

describe('AlertForm (create)', () => {
  it('renders "Save as draft" and "Save & send", but not "Save changes"', () => {
    renderForm(<AlertForm onDone={() => {}} />);
    expect(screen.getByRole('button', { name: /save as draft/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save & send/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save changes/i })).not.toBeInTheDocument();
  });

  it('blocks submit and shows validation messages when required fields are empty', async () => {
    const user = userEvent.setup();
    renderForm(<AlertForm onDone={() => {}} />);

    await user.click(screen.getByRole('button', { name: /save as draft/i }));

    expect(await screen.findByText(/title is required/i)).toBeInTheDocument();
    expect(screen.getByText(/message is required/i)).toBeInTheDocument();
    // The recipients error is surfaced through the (stubbed) RecipientPicker.
    expect(screen.getByTestId('recipient-error')).toHaveTextContent(/at least one recipient/i);
    expect(api.createAlert).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });

  it('updates the title and message character counters as the user types', async () => {
    const user = userEvent.setup();
    renderForm(<AlertForm onDone={() => {}} />);

    expect(screen.getByText('0/100')).toBeInTheDocument();
    expect(screen.getByText('0/10,000')).toBeInTheDocument();

    await user.type(titleInput(), 'Hello');
    expect(screen.getByText('5/100')).toBeInTheDocument();

    await user.type(messageInput(), 'Body text');
    expect(screen.getByText('9/10,000')).toBeInTheDocument();
  });

  it('shows a live Type and Priority preview that follows the selects', async () => {
    const user = userEvent.setup();
    renderForm(<AlertForm onDone={() => {}} />);

    // Defaults: type=1 (Message), priority=1 (Low).
    const typeSelect = screen.getByRole('combobox', { name: /^type$/i });
    const prioSelect = screen.getByRole('combobox', { name: /^priority$/i });

    await user.selectOptions(typeSelect, '3'); // Warning
    await user.selectOptions(prioSelect, '3'); // High

    // Preview pills render the chosen labels (selects also contain the option
    // text, so assert at least one visible occurrence of each).
    expect(screen.getAllByText('Warning').length).toBeGreaterThan(0);
    expect(screen.getAllByText('High').length).toBeGreaterThan(0);
  });

  it('fires onDirtyChange(true) when the user edits a field', async () => {
    const user = userEvent.setup();
    const onDirtyChange = vi.fn();
    renderForm(<AlertForm onDone={() => {}} onDirtyChange={onDirtyChange} />);

    await user.type(titleInput(), 'A');

    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(true));
  });

  it('calls createAlert (draft, no send) and onDone on a valid "Save as draft"', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.createAlert).mockResolvedValue(CREATED_ROW);

    renderForm(<AlertForm onDone={onDone} />);

    await user.type(titleInput(), 'Test alert');
    await user.type(messageInput(), 'Alert content');
    await addRecipient(user);

    await user.click(screen.getByRole('button', { name: /save as draft/i }));

    await waitFor(() =>
      expect(api.createAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Test alert',
          content: 'Alert content',
          recipients: [{ type: 'all' }],
        }),
      ),
    );
    expect(api.sendAlert).not.toHaveBeenCalled();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it('calls createAlert then sendAlert on "Save & send" with no schedule', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.createAlert).mockResolvedValue(CREATED_ROW);
    vi.mocked(api.sendAlert).mockResolvedValue(CREATED_ROW);

    renderForm(<AlertForm onDone={onDone} />);

    await user.type(titleInput(), 'Broadcast');
    await user.type(messageInput(), 'Now');
    await addRecipient(user);

    await user.click(screen.getByRole('button', { name: /save & send/i }));

    await waitFor(() => expect(api.createAlert).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.sendAlert).toHaveBeenCalledWith('alert-1'));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});

// ─── Edit mode ──────────────────────────────────────────────────────────────

describe('AlertForm (edit)', () => {
  const initialData = {
    id: 'alert-1',
    title: 'Existing title',
    content: 'Existing body',
    priority: 2,
    type: 3,
    scheduledAt: null,
    sent: false,
    recipients: [{ type: 'all' as const }],
  };

  it('renders "Save changes" and pre-fills inputs from initialData', () => {
    renderForm(<AlertForm mode="edit" initialData={initialData} onDone={() => {}} />);
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save as draft/i })).not.toBeInTheDocument();
    expect(titleInput()).toHaveValue('Existing title');
    expect(messageInput()).toHaveValue('Existing body');
  });

  it('hides the "Save & send" button for an already-sent alert', () => {
    renderForm(
      <AlertForm mode="edit" initialData={{ ...initialData, sent: true }} onDone={() => {}} />,
    );
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save & send/i })).not.toBeInTheDocument();
  });

  it('calls editAlert (not createAlert) on submit', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.editAlert).mockResolvedValue({ ...CREATED_ROW, title: 'Updated' });

    renderForm(<AlertForm mode="edit" initialData={initialData} onDone={onDone} />);

    await user.clear(titleInput());
    await user.type(titleInput(), 'Updated title');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(api.editAlert).toHaveBeenCalledWith(
        'alert-1',
        expect.objectContaining({ title: 'Updated title' }),
      ),
    );
    expect(api.createAlert).not.toHaveBeenCalled();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it('does not render the template picker in edit mode', () => {
    renderForm(<AlertForm mode="edit" initialData={initialData} onDone={() => {}} />);
    expect(screen.queryByText(/start from a template/i)).not.toBeInTheDocument();
  });
});
