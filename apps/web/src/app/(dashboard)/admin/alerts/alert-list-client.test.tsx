// @vitest-environment jsdom
/**
 * `<AlertListClient>` RTL tests — adapted to the rebuilt alerts list.
 *
 * The current list: cursor-based useInfiniteQuery (PAGE_SIZE 8); filters
 * (type/priority/status/search) sent to the API; a text "Table"/"Cards" view
 * toggle; a bulk-action bar with Mark read + Delete; empty/loading/error
 * states. Create/detail/edit are in-place, state-driven modals (no route
 * navigation). Per-row + bulk delete go through a single, local state-driven
 * `ConfirmDialog` (`.g-confirm` markup) — the test clicks its Delete button to
 * confirm.
 *
 * Mocks: lib/api/alert (the data layer), ToastContext, and the jsdom-missing
 * IntersectionObserver. AlertForm / AlertDetailBody are stubbed so the list
 * tests stay focused on list behaviour.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../../messages/en.json';

// ─── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/alert', () => ({
  ApiError: class ApiError extends Error {
    status = 500;
    code = 'ERR';
  },
  listAlerts: vi.fn(),
  getAlert: vi.fn(),
  deleteAlert: vi.fn(),
  bulkDeleteAlerts: vi.fn(),
  bulkMarkAlertsRead: vi.fn(),
  sendAlert: vi.fn(),
  markAlertRead: vi.fn(),
}));

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn(), undo: vi.fn() };
vi.mock('@/context/ToastContext', () => ({ useToast: () => toast }));

// The create/detail/edit modals embed these; stub them so the list tests stay
// focused on list behaviour (they pull in async data sources otherwise).
vi.mock('@/components/alerts/AlertForm', () => ({
  AlertForm: ({ mode }: { mode?: string }) => <div data-testid="alert-form">form:{mode ?? 'create'}</div>,
}));
vi.mock('@/components/alerts/AlertDetailBody', () => ({
  AlertDetailBody: ({ id }: { id?: string }) => <div data-testid="alert-detail-body">detail:{id}</div>,
}));

import * as api from '@/lib/api/alert';
import type { AlertRow } from '@/lib/api/alert';
import { AlertListClient } from './alert-list-client';

const ALERT_A: AlertRow = {
  id: 'a-1',
  title: 'Maintenance tonight',
  content: 'Body A',
  priority: 1,
  type: 1,
  scheduledAt: null,
  sent: false,
  softDelete: null,
  createdAt: '2026-01-10T08:00:00Z',
  userId: 'u1',
  createdBy: { id: 'u1', firstName: 'Alice', lastName: null, email: 'alice@example.com' },
  alertUsers: [],
  recipients: [{ recipientType: 'all', recipientId: null }],
};
const ALERT_B: AlertRow = {
  id: 'a-2',
  title: 'Policy update',
  content: 'Body B',
  priority: 3,
  type: 3,
  scheduledAt: null,
  sent: true,
  softDelete: null,
  createdAt: '2026-01-12T08:00:00Z',
  userId: 'u2',
  createdBy: { id: 'u2', firstName: null, lastName: 'Smith', email: 'smith@example.com' },
  alertUsers: [],
  recipients: [
    { recipientType: 'role', recipientId: 'r1' },
    { recipientType: 'user', recipientId: 'u3' },
  ],
};

afterEach(() => cleanup());

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.IntersectionObserver = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
    takeRecords = vi.fn().mockReturnValue([]);
  } as unknown as typeof IntersectionObserver;
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

function renderList(ui: ReactElement) {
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

function mockList(rows: AlertRow[], nextCursor: string | null = null) {
  vi.mocked(api.listAlerts).mockResolvedValue({ rows, nextCursor });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('AlertListClient — rendering', () => {
  it('shows the skeleton (no rows, no error) while loading', () => {
    vi.mocked(api.listAlerts).mockReturnValue(
      new Promise(() => {}) as ReturnType<typeof api.listAlerts>,
    );
    const { container } = renderList(<AlertListClient />);
    expect(container.querySelector('.g-skel')).toBeTruthy();
    expect(screen.queryByText(/no alerts yet/i)).not.toBeInTheDocument();
  });

  it('shows the empty state with a "Create alert" CTA when zero rows return', async () => {
    mockList([]);
    renderList(<AlertListClient />);
    const empty = (await screen.findByText(/no alerts yet/i)).closest('.g-empty');
    expect(empty).not.toBeNull();
    if (!empty) throw new Error('empty state not found');
    // Both the header and the empty-state render a Create button; scope to the CTA.
    expect(within(empty as HTMLElement).getByRole('button', { name: /create alert/i })).toBeInTheDocument();
  });

  it('shows the error box with a Retry button when the query fails', async () => {
    vi.mocked(api.listAlerts).mockRejectedValue(new Error('network down'));
    renderList(<AlertListClient />);
    expect(await screen.findByText(/couldn't load alerts/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('renders rows in the table view by default with the right status badges', async () => {
    mockList([ALERT_A, ALERT_B]);
    renderList(<AlertListClient />);

    expect(await screen.findByText('Maintenance tonight')).toBeInTheDocument();
    expect(screen.getByText('Policy update')).toBeInTheDocument();

    const draftRow = screen.getByText('Maintenance tonight').closest('tr');
    expect(draftRow).not.toBeNull();
    if (draftRow) expect(within(draftRow).getByText('Draft')).toBeInTheDocument();

    const sentRow = screen.getByText('Policy update').closest('tr');
    expect(sentRow).not.toBeNull();
    if (sentRow) expect(within(sentRow).getByText('Sent')).toBeInTheDocument();
  });
});

describe('AlertListClient — view toggle', () => {
  it('switches from table to cards and back', async () => {
    mockList([ALERT_A]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);

    await screen.findByText('Maintenance tonight');
    expect(screen.getByRole('table')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cards/i }));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    // Card view shows a body snippet that the table view does not.
    expect(screen.getByText('Body A')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /table/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});

describe('AlertListClient — in-place modals', () => {
  it('opens the create modal in place (no navigation) when "Create alert" is clicked', async () => {
    mockList([ALERT_A]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);
    await screen.findByText('Maintenance tonight');

    expect(screen.queryByTestId('alert-form')).not.toBeInTheDocument();
    // With rows present, only the header Create button is shown.
    await user.click(screen.getByRole('button', { name: /create alert/i }));

    // The create form renders inside a dialog modal — no URL change.
    const form = await screen.findByTestId('alert-form');
    expect(form).toHaveTextContent('form:create');
    expect(form.closest('[role="dialog"]')).not.toBeNull();
  });

  it('opens the detail modal in place when a row title is clicked', async () => {
    vi.mocked(api.getAlert).mockResolvedValue(ALERT_B);
    mockList([ALERT_A, ALERT_B]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);

    await user.click(await screen.findByText('Policy update'));

    const body = await screen.findByTestId('alert-detail-body');
    expect(body).toHaveTextContent('detail:a-2');
    expect(body.closest('[role="dialog"]')).not.toBeNull();
  });
});

describe('AlertListClient — filters', () => {
  it('sends the type filter to the API', async () => {
    mockList([ALERT_A]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);
    await screen.findByText('Maintenance tonight');

    await user.selectOptions(screen.getByRole('combobox', { name: /^type$/i }), '1');

    await waitFor(() =>
      expect(api.listAlerts).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 1, limit: 8 }),
      ),
    );
  });

  it('sends the priority filter to the API', async () => {
    mockList([ALERT_A]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);
    await screen.findByText('Maintenance tonight');

    await user.selectOptions(screen.getByRole('combobox', { name: /^priority$/i }), '3');

    await waitFor(() =>
      expect(api.listAlerts).toHaveBeenLastCalledWith(
        expect.objectContaining({ priority: 3 }),
      ),
    );
  });

  it('maps the status filter to the `sent` flag', async () => {
    mockList([ALERT_A]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);
    await screen.findByText('Maintenance tonight');

    await user.selectOptions(screen.getByRole('combobox', { name: /^status$/i }), 'sent');

    await waitFor(() =>
      expect(api.listAlerts).toHaveBeenLastCalledWith(expect.objectContaining({ sent: true })),
    );
  });

  it('sends the debounced search term to the API', async () => {
    mockList([ALERT_A]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);
    await screen.findByText('Maintenance tonight');

    await user.type(screen.getByPlaceholderText(/search alerts/i), 'Policy');

    await waitFor(
      () =>
        expect(api.listAlerts).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: 'Policy' }),
        ),
      { timeout: 2000 },
    );
  });

  it('shows the Clear button only when a filter is active', async () => {
    mockList([ALERT_A]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);
    await screen.findByText('Maintenance tonight');

    expect(screen.queryByRole('button', { name: /^clear$/i })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: /^type$/i }), '1');

    expect(await screen.findByRole('button', { name: /^clear$/i })).toBeInTheDocument();
  });
});

describe('AlertListClient — bulk selection', () => {
  it('shows the bulk bar and calls bulkMarkAlertsRead for the selected rows', async () => {
    vi.mocked(api.bulkMarkAlertsRead).mockResolvedValue({ ok: true });
    mockList([ALERT_A, ALERT_B]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);

    await screen.findByText('Maintenance tonight');
    await user.click(screen.getByRole('checkbox', { name: /select all/i }));

    expect(await screen.findByText(/2 selected/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /mark read/i }));

    await waitFor(() =>
      expect(api.bulkMarkAlertsRead).toHaveBeenCalledWith(['a-1', 'a-2']),
    );
  });

  it('opens exactly one confirm for bulk delete and calls bulkDeleteAlerts on confirm', async () => {
    vi.mocked(api.bulkDeleteAlerts).mockResolvedValue({ ok: true, deleted: 1 });
    mockList([ALERT_A]);
    const user = userEvent.setup();
    const { container } = renderList(<AlertListClient />);

    await screen.findByText('Maintenance tonight');
    await user.click(screen.getByRole('checkbox', { name: /select maintenance tonight/i }));

    const bulkBar = (await screen.findByText(/1 selected/i)).closest('div');
    expect(bulkBar).not.toBeNull();
    if (!bulkBar) throw new Error('bulk bar not found');
    await user.click(within(bulkBar).getByRole('button', { name: /^delete$/i }));

    // Exactly one confirm dialog renders (single shared ConfirmDialog).
    const confirmDialog = await screen.findByRole('alertdialog');
    expect(container.querySelectorAll('.g-confirm')).toHaveLength(1);

    // The mutation only fires once the confirm's Delete button is clicked.
    expect(api.bulkDeleteAlerts).not.toHaveBeenCalled();
    await user.click(within(confirmDialog).getByRole('button', { name: /^delete$/i }));

    await waitFor(() => expect(api.bulkDeleteAlerts).toHaveBeenCalledWith(['a-1']));
  });

  it('clears the selection (and bulk bar) via the Clear button', async () => {
    mockList([ALERT_A, ALERT_B]);
    const user = userEvent.setup();
    renderList(<AlertListClient />);

    await screen.findByText('Maintenance tonight');
    await user.click(screen.getByRole('checkbox', { name: /select all/i }));
    const bar = await screen.findByText(/2 selected/i);

    const barEl = bar.closest('div');
    if (!barEl) throw new Error('bulk bar not found');
    await user.click(within(barEl).getByRole('button', { name: /^clear$/i }));

    await waitFor(() => expect(screen.queryByText(/2 selected/i)).not.toBeInTheDocument());
  });
});
