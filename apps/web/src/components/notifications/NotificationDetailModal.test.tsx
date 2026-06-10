// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from '../../../messages/en.json';
import type { NotificationItem } from '@/lib/api/notifications';
import { NotificationDetailModal } from './NotificationDetailModal';

function wrap(ui: ReactElement) {
  return <NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>;
}

const base: NotificationItem = {
  id: 'n1',
  userId: 'u1',
  title: 'Scheduled Maintenance',
  body: 'First line.\nSecond line.',
  type: 3, // warning
  link: null,
  read: false,
  createdAt: new Date('2026-01-15T10:00:00Z').toISOString(),
  readAt: null,
};

afterEach(() => cleanup());

describe('NotificationDetailModal', () => {
  it('renders nothing when notification is null', () => {
    render(wrap(<NotificationDetailModal notification={null} onClose={() => {}} />));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows title, type label and the full message', () => {
    render(wrap(<NotificationDetailModal notification={base} onClose={() => {}} />));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Scheduled Maintenance')).toBeInTheDocument();
    expect(screen.getByText(/Warning/)).toBeInTheDocument(); // type 3 → notificationBell.types.warning
    expect(screen.getByText('Message')).toBeInTheDocument(); // messageLabel
    expect(screen.getByText(/First line\./)).toBeInTheDocument();
  });

  it('Escape closes', () => {
    const onClose = vi.fn();
    render(wrap(<NotificationDetailModal notification={base} onClose={onClose} />));
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides "Go to page" for alert links, shows it for other links and calls onGoToLink', () => {
    const onGoToLink = vi.fn();
    render(wrap(<NotificationDetailModal notification={{ ...base, link: '/admin/alerts/abc' }} onClose={() => {}} onGoToLink={onGoToLink} />));
    expect(screen.queryByText('Go to page')).toBeNull();
    cleanup();

    render(wrap(<NotificationDetailModal notification={{ ...base, link: '/library/42' }} onClose={() => {}} onGoToLink={onGoToLink} />));
    fireEvent.click(screen.getByText('Go to page'));
    expect(onGoToLink).toHaveBeenCalledWith('/library/42');
  });
});
