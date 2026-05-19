// @vitest-environment jsdom
/**
 * `<AlertDetailBody>` RTL tests (MF-2, Modal Forms batch B).
 *
 * Strategy: mock the alert API; render the chrome-agnostic detail body inside
 * next-intl + a fresh QueryClient and assert:
 * 1. Shows loading state while the query is pending.
 * 2. Renders alert metadata on success (title, type, priority, status).
 * 3. Shows error state when the API call fails.
 * 4. Delete button triggers the delete mutation and calls onClose on success.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
  type RenderResult,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/alert', () => ({
  getAlert: vi.fn(),
  deleteAlert: vi.fn(),
  markAlertRead: vi.fn(),
  sendAlert: vi.fn(),
}));

import * as api from '@/lib/api/alert';
import type { AlertRow } from '@/lib/api/alert';
import { AlertDetailBody } from './AlertDetailBody';

const ALERT_FIXTURE: AlertRow = {
  id: 'alert-1',
  title: 'Important Notice',
  content: 'This is the alert message body.',
  priority: 2,
  type: 1,
  scheduledAt: null,
  sent: false,
  createdAt: new Date('2026-01-15T10:00:00Z').toISOString(),
  userId: 'u1',
  createdBy: {
    id: 'u1',
    firstName: 'Alice',
    lastName: 'Smith',
    email: 'alice@example.com',
  },
  alertUsers: [],
  recipients: [{ recipientType: 'all', recipientId: null }],
};

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom has no matchMedia
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

function renderDetail(ui: ReactElement): RenderResult {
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

describe('AlertDetailBody', () => {
  it('shows a loading indicator while the alert is being fetched', () => {
    // getAlert never resolves within this test.
    vi.mocked(api.getAlert).mockReturnValue(new Promise(() => {}));
    renderDetail(<AlertDetailBody id="alert-1" />);

    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('renders alert title, content, and metadata after loading', async () => {
    vi.mocked(api.getAlert).mockResolvedValue(ALERT_FIXTURE);

    renderDetail(<AlertDetailBody id="alert-1" />);

    // Title
    expect(await screen.findByText('Important Notice')).toBeInTheDocument();
    // Content
    expect(screen.getByText('This is the alert message body.')).toBeInTheDocument();
    // Status badge
    expect(screen.getByText('Draft')).toBeInTheDocument();
    // Type label (type=1 → Message) — may appear multiple times (meta row + section heading).
    expect(screen.getAllByText('Message').length).toBeGreaterThan(0);
    // Priority label (priority=2 → Medium)
    expect(screen.getByText('Medium')).toBeInTheDocument();
    // Recipient summary (all)
    expect(screen.getByText(/All users/)).toBeInTheDocument();
  });

  it('shows the "Send now" button when the alert has not been sent', async () => {
    vi.mocked(api.getAlert).mockResolvedValue({ ...ALERT_FIXTURE, sent: false });

    renderDetail(<AlertDetailBody id="alert-1" />);

    await screen.findByText('Important Notice');
    expect(screen.getByRole('button', { name: /send now/i })).toBeInTheDocument();
  });

  it('does NOT show "Send now" for an already-sent alert', async () => {
    vi.mocked(api.getAlert).mockResolvedValue({ ...ALERT_FIXTURE, sent: true });

    renderDetail(<AlertDetailBody id="alert-1" />);

    await screen.findByText('Important Notice');
    expect(screen.queryByRole('button', { name: /send now/i })).not.toBeInTheDocument();
  });

  it('shows an error message when getAlert rejects', async () => {
    vi.mocked(api.getAlert).mockRejectedValue(new Error('not found'));

    renderDetail(<AlertDetailBody id="alert-1" />);

    // After the query fails, the not-found message appears.
    expect(await screen.findByText(/alert not found/i)).toBeInTheDocument();
  });

  it('calls deleteAlert and onClose when delete is confirmed', async () => {
    vi.mocked(api.getAlert).mockResolvedValue(ALERT_FIXTURE);
    vi.mocked(api.deleteAlert).mockResolvedValue(undefined);

    const onClose = vi.fn();
    const user = userEvent.setup();

    // window.confirm needs to return true for the delete to proceed.
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    renderDetail(<AlertDetailBody id="alert-1" onClose={onClose} />);

    await screen.findByText('Important Notice');
    await user.click(screen.getByRole('button', { name: /delete/i }));

    await waitFor(() => expect(api.deleteAlert).toHaveBeenCalledWith('alert-1'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    vi.restoreAllMocks();
  });

  it('calls markAlertRead when "Mark read" is clicked', async () => {
    vi.mocked(api.getAlert).mockResolvedValue(ALERT_FIXTURE);
    vi.mocked(api.markAlertRead).mockResolvedValue(undefined);

    const user = userEvent.setup();
    renderDetail(<AlertDetailBody id="alert-1" />);

    await screen.findByText('Important Notice');
    await user.click(screen.getByRole('button', { name: /mark read/i }));

    await waitFor(() => expect(api.markAlertRead).toHaveBeenCalledWith('alert-1'));
  });
});
