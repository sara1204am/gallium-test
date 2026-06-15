// @vitest-environment jsdom
/**
 * `<ResponsesBrowser>` RTL tests — the Phase-4 TanStack Query rebuild.
 *
 * Covers the three data states the component now renders explicitly:
 *   - loading  → spinner + "Loading responses…"
 *   - empty    → empty-state title/description
 *   - error    → the surfaced load-error message (no longer swallowed)
 *   - data     → a row per response (id + status), with the amendment timeline
 *               loaded per row via its own query.
 *
 * The API client and `useSession` are mocked at the boundary so no network or
 * cookie state is needed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../messages/en.json';
import { ToastProvider } from '@/context/ToastContext';

vi.mock('@/lib/api/form-engine', () => ({
  listFormResponses: vi.fn(),
  listResponseAmendments: vi.fn(),
}));

vi.mock('@/hooks/useSession', () => ({
  useSession: vi.fn(),
}));

// useConnectivity drives the child Export/Amend buttons; default to online.
vi.mock('@/hooks/useConnectivity', () => ({
  useConnectivity: () => ({ isOnline: true }),
}));

import * as api from '@/lib/api/form-engine';
import { useSession } from '@/hooks/useSession';
import { ResponsesBrowser } from './ResponsesBrowser';

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function renderBrowser() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ToastProvider>{children}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  return render(<ResponsesBrowser formId="form-1" />, { wrapper: Wrapper });
}

afterEach(() => cleanup());
beforeEach(() => {
  vi.clearAllMocks();
  // Default: non-admin viewer so the amend buttons stay hidden in most tests.
  vi.mocked(useSession).mockReturnValue({ status: 'authenticated', user: null });
  vi.mocked(api.listResponseAmendments).mockResolvedValue({ amendments: [] });
});

describe('ResponsesBrowser (Phase 4 — TanStack Query)', () => {
  it('shows a loading state while the responses query is pending', () => {
    const d = deferred<{ items: never[]; total: number }>();
    vi.mocked(api.listFormResponses).mockReturnValue(d.promise);

    renderBrowser();

    expect(screen.getByText('Loading responses…')).toBeInTheDocument();
  });

  it('shows the empty state when no responses exist', async () => {
    vi.mocked(api.listFormResponses).mockResolvedValue({ items: [], total: 0 });

    renderBrowser();

    expect(await screen.findByText('No responses yet')).toBeInTheDocument();
    expect(
      screen.getByText('Responses submitted for this form will appear here.'),
    ).toBeInTheDocument();
  });

  it('surfaces the load error message instead of swallowing it', async () => {
    vi.mocked(api.listFormResponses).mockRejectedValue(new Error('boom'));

    renderBrowser();

    expect(
      await screen.findByText('Could not load responses. Please try again.'),
    ).toBeInTheDocument();
  });

  it('renders a row per response once data loads', async () => {
    vi.mocked(api.listFormResponses).mockResolvedValue({
      items: [
        {
          id: 'resp-1',
          userEmail: 'a@example.com',
          userName: 'Ann',
          submittedAt: '2026-06-01T00:00:00.000Z',
          status: 'submitted',
          values: { name: 'Ann' },
        },
      ],
      total: 1,
    });

    renderBrowser();

    expect(await screen.findByText('resp-1')).toBeInTheDocument();
    expect(screen.getByText('submitted')).toBeInTheDocument();
  });
});
