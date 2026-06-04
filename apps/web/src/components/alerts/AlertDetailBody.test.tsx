// @vitest-environment jsdom
/**
 * `<AlertDetailBody>` RTL tests — adapted to the rebuilt alerts module.
 *
 * The current detail body is read-only: action buttons (Send / Edit / Delete)
 * now live in the list client's detail-modal footer, not here. The body accepts
 * either an `id` (fetched via TanStack Query) or an `alert` prop used directly.
 * We exercise both: the prop path for deterministic content assertions, and the
 * `id` path for loading/error states.
 *
 * Covered: meta grid (type/priority/status/createdBy), recipient chips resolved
 * to real names (role/office/user via listRoles/listOffices/listAdminUsers) +
 * broadcast pill, message box, and the read-receipts table/progress with sent
 * vs. not-sent rendering (incl. real names instead of raw UUIDs).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';

vi.mock('@/lib/api/alert', () => ({
  ApiError: class ApiError extends Error {
    status = 500;
    code = 'ERR';
  },
  getAlert: vi.fn(),
  listRoles: vi.fn(),
  listOffices: vi.fn(),
  listAdminUsers: vi.fn(),
}));

import * as api from '@/lib/api/alert';
import type { AlertRow } from '@/lib/api/alert';
import { AlertDetailBody } from './AlertDetailBody';

const BASE: AlertRow = {
  id: 'alert-1',
  title: 'Important Notice',
  content: 'This is the alert message body.',
  priority: 2, // Medium
  type: 1, // Message
  scheduledAt: null,
  sent: false,
  softDelete: null,
  createdAt: new Date('2026-01-15T10:00:00Z').toISOString(),
  userId: 'u1',
  createdBy: { id: 'u1', firstName: 'Alice', lastName: 'Smith', email: 'alice@example.com' },
  alertUsers: [],
  recipients: [{ recipientType: 'all', recipientId: null }],
};

afterEach(() => cleanup());
beforeEach(() => {
  vi.clearAllMocks();
  // Default the recipient name-resolution sources to empty so queries resolve.
  vi.mocked(api.listRoles).mockResolvedValue([]);
  vi.mocked(api.listOffices).mockResolvedValue({ rows: [], total: 0 });
  vi.mocked(api.listAdminUsers).mockResolvedValue({ rows: [], nextCursor: null });
});

function renderDetail(ui: ReactElement) {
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

// ─── Content (alert prop path — no fetch) ──────────────────────────────────────

describe('AlertDetailBody — content', () => {
  it('renders the meta grid: type, priority, draft status and creator name', () => {
    renderDetail(<AlertDetailBody alert={BASE} />);

    // Type tag (Message) + Priority pill (Medium) + Draft status badge.
    expect(screen.getAllByText('Message').length).toBeGreaterThan(0);
    expect(screen.getByText('Medium')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    // Creator real name (not the UUID).
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
    expect(screen.queryByText('u1')).not.toBeInTheDocument();
  });

  it('renders the message box content', () => {
    renderDetail(<AlertDetailBody alert={BASE} />);
    expect(screen.getByText('This is the alert message body.')).toBeInTheDocument();
  });

  it('renders the broadcast pill for an "all" recipient', () => {
    renderDetail(<AlertDetailBody alert={BASE} />);
    // detail.recipientAll = "All active users"
    expect(screen.getByText('All active users')).toBeInTheDocument();
  });

  it('resolves individual recipient chips to real names (not raw ids)', async () => {
    vi.mocked(api.listRoles).mockResolvedValue([{ id: 'role-abc', name: 'Caseworkers' } as never]);
    vi.mocked(api.listAdminUsers).mockResolvedValue({
      rows: [{ id: 'user-xyz', firstName: 'Nadia', lastName: 'Khan', email: 'nadia@example.com', status: 'active' } as never],
      nextCursor: null,
    });
    const alert: AlertRow = {
      ...BASE,
      recipients: [
        { recipientType: 'role', recipientId: 'role-abc' },
        { recipientType: 'user', recipientId: 'user-xyz' },
      ],
    };
    renderDetail(<AlertDetailBody alert={alert} />);
    // Names resolve asynchronously via the lookup queries.
    expect(await screen.findByText('Caseworkers')).toBeInTheDocument();
    expect(await screen.findByText('Nadia Khan')).toBeInTheDocument();
    // Raw ids must not be rendered once resolved.
    expect(screen.queryByText('role-abc')).not.toBeInTheDocument();
    expect(screen.queryByText('user-xyz')).not.toBeInTheDocument();
    expect(screen.queryByText('All active users')).not.toBeInTheDocument();
  });

  it('renders the "Scheduled" status for an unsent scheduled alert', () => {
    renderDetail(
      <AlertDetailBody alert={{ ...BASE, scheduledAt: '2099-01-01T00:00:00Z' }} />,
    );
    // "Scheduled" appears both as the status badge and the meta-cell label.
    expect(screen.getAllByText('Scheduled').length).toBeGreaterThan(0);
  });
});

// ─── Read receipts (sent vs not-sent) ──────────────────────────────────────────

describe('AlertDetailBody — read receipts', () => {
  it('does NOT render the read-receipts section for an unsent alert', () => {
    renderDetail(<AlertDetailBody alert={BASE} />);
    expect(screen.queryByText(/read receipts/i)).not.toBeInTheDocument();
  });

  it('renders the read-receipts table, progress count and real names for a sent alert', () => {
    const sent: AlertRow = {
      ...BASE,
      sent: true,
      alertUsers: [
        {
          userId: 'user-uuid-1',
          readAt: new Date('2026-01-20T08:00:00Z').toISOString(),
          user: { firstName: 'Bob', lastName: 'Jones', email: 'bob@example.com' },
        },
        {
          userId: 'user-uuid-2',
          readAt: null,
          user: { firstName: null, lastName: null, email: 'carol@example.com' },
        },
      ],
    };
    renderDetail(<AlertDetailBody alert={sent} />);

    expect(screen.getByText(/read receipts/i)).toBeInTheDocument();
    // 1 of 2 read.
    expect(screen.getByText('1/2 read')).toBeInTheDocument();

    // Real name + email fallback rendered; the unread row shows the Unread tag.
    // carol has no name → her email is used both as the display name and as the
    // email subline, so it appears more than once.
    expect(screen.getByText('Bob Jones')).toBeInTheDocument();
    expect(screen.getAllByText('carol@example.com').length).toBeGreaterThan(0);
    expect(screen.getByText('Unread')).toBeInTheDocument();

    // Raw UUIDs must never be rendered.
    expect(screen.queryByText('user-uuid-1')).not.toBeInTheDocument();
    expect(screen.queryByText('user-uuid-2')).not.toBeInTheDocument();
  });

  it('renders the "no read activity" hint for a sent alert with no receipts', () => {
    renderDetail(<AlertDetailBody alert={{ ...BASE, sent: true, alertUsers: [] }} />);
    expect(screen.getByText(/read receipts/i)).toBeInTheDocument();
    expect(screen.getByText('0/0 read')).toBeInTheDocument();
    expect(screen.getByText(/no read activity recorded yet/i)).toBeInTheDocument();
  });

  it('marks the sent status badge and read-receipt table header', () => {
    const sent: AlertRow = {
      ...BASE,
      sent: true,
      alertUsers: [
        {
          userId: 'u-9',
          readAt: new Date('2026-01-20T08:00:00Z').toISOString(),
          user: { firstName: 'Dee', lastName: 'Ray', email: 'dee@example.com' },
        },
      ],
    };
    renderDetail(<AlertDetailBody alert={sent} />);
    expect(screen.getByText('Sent')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Recipient')).toBeInTheDocument();
    expect(within(table).getByText('Read at')).toBeInTheDocument();
  });
});

// ─── Fetch path (id) — loading / error ─────────────────────────────────────────

describe('AlertDetailBody — fetch states', () => {
  it('shows a loading skeleton while the alert is being fetched', () => {
    vi.mocked(api.getAlert).mockReturnValue(new Promise<AlertRow>(() => {}));
    const { container } = renderDetail(<AlertDetailBody id="alert-1" />);
    // The loading branch renders `.g-skel` placeholders (no message box yet).
    expect(container.querySelector('.g-skel')).toBeTruthy();
    expect(screen.queryByText('This is the alert message body.')).not.toBeInTheDocument();
  });

  it('shows the not-found error box when the fetch rejects', async () => {
    vi.mocked(api.getAlert).mockRejectedValue(new Error('boom'));
    renderDetail(<AlertDetailBody id="alert-1" />);
    expect(await screen.findByText(/alert not found/i)).toBeInTheDocument();
  });

  it('renders fetched content on success', async () => {
    vi.mocked(api.getAlert).mockResolvedValue(BASE);
    renderDetail(<AlertDetailBody id="alert-1" />);
    expect(await screen.findByText('This is the alert message body.')).toBeInTheDocument();
  });
});
