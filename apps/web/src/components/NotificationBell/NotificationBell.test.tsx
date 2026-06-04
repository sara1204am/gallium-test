// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { NotificationEvent } from '@ga10/shared';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';

// Capture the onNotification callback the bell registers with the socket hook.
const sock: { onNotification?: (e: NotificationEvent) => void } = {};
vi.mock('@/hooks/useNotificationSocket', () => ({
  useNotificationSocket: (opts?: { onNotification?: (e: NotificationEvent) => void }) => {
    sock.onNotification = opts?.onNotification;
    return { status: 'connected', connected: true };
  },
}));

const toast = { info: vi.fn(), warn: vi.fn(), success: vi.fn(), error: vi.fn(), undo: vi.fn() };
vi.mock('@/context/ToastContext', () => ({ useToast: () => toast }));

vi.mock('@/lib/api/notifications', () => ({
  listNotifications: vi.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}));
vi.mock('@/components/notifications/NotificationDetailModal', () => ({ NotificationDetailModal: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { NotificationBell } from './NotificationBell';

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sock.onNotification = undefined;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('NotificationBell real-time toasts', () => {
  it('warns immediately for a high-priority arrival and shows a coalesced info toast', async () => {
    vi.useFakeTimers();
    render(wrap(<NotificationBell />));
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      sock.onNotification?.({ id: 'n1', title: 'Critical incident', level: 'error', priority: 3 });
    });
    expect(toast.warn).toHaveBeenCalledWith('High-priority alert', 'Critical incident');
    expect(toast.info).not.toHaveBeenCalled(); // debounced

    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it('does not warn for a non-high-priority arrival', async () => {
    vi.useFakeTimers();
    render(wrap(<NotificationBell />));
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      sock.onNotification?.({ id: 'n2', title: 'Heads up', level: 'info', priority: 1 });
    });
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(toast.warn).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledTimes(1);
  });
});
