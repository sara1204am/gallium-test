// @vitest-environment jsdom
/**
 * UX-005 — `<OfflineBadge />` v2 reads `useConnectivity()`.
 *
 *  1. Not rendered when online with 0 pending.
 *  2. With 3 pending it shows the count "3" and an accessible label.
 *  3. Offline → red cloud icon.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import { OfflineBadge } from './OfflineBadge';
import { useConnectivityStore } from '@/store/connectivityStore';
import { useSyncStore } from '@/store/syncStore';
import en from '../../messages/en.json';

function renderBadge() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <OfflineBadge />
    </NextIntlClientProvider>,
  );
}

describe('OfflineBadge', () => {
  beforeEach(() => {
    useConnectivityStore.setState({
      status: 'online',
      lastTransition: null,
      healthFailures: 0,
      wsDisconnectedSince: null,
    });
    useSyncStore.getState().reset();
  });

  afterEach(() => cleanup());

  it('renders nothing when online with no pending ops', () => {
    renderBadge();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the count and an accessible label with 3 pending', () => {
    useSyncStore.setState({ pendingCount: 3 });
    renderBadge();
    const btn = screen.getByRole('button');
    expect(btn.textContent).toContain('3');
    expect(btn.getAttribute('aria-label')).toContain('3');
    expect(btn.getAttribute('aria-label')?.toLowerCase()).toContain('pending');
    expect(btn.querySelector('.pi-sync')).not.toBeNull();
  });

  it('uses the cloud icon when offline', () => {
    useConnectivityStore.setState({ status: 'offline' });
    useSyncStore.setState({ pendingCount: 1 });
    renderBadge();
    const btn = screen.getByRole('button');
    expect(btn.querySelector('.pi-cloud')).not.toBeNull();
  });
});
