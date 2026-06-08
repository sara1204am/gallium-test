// @vitest-environment jsdom
/**
 * UX-003 — `<ConnectivityBanner />`.
 *
 *  1. Not in the DOM when online with an empty outbox.
 *  2. Visible with role=status + aria-live=polite + warn variant when unstable.
 *  3. Visible (error variant) and translated when offline.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import { ConnectivityBanner } from './ConnectivityBanner';
import { useConnectivityStore } from '@/store/connectivityStore';
import { useSyncStore } from '@/store/syncStore';
import en from '../../messages/en.json';

function renderBanner() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ConnectivityBanner />
    </NextIntlClientProvider>,
  );
}

describe('ConnectivityBanner', () => {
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
    renderBanner();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('renders a warn (yellow) banner with aria-live=polite when unstable', () => {
    useConnectivityStore.setState({ status: 'unstable' });
    renderBanner();
    const el = screen.getByRole('status');
    expect(el.getAttribute('aria-live')).toBe('polite');
    expect(el.getAttribute('data-variant')).toBe('warn');
    expect(el.textContent).toContain(en.offline.unstable.title);
  });

  it('renders an error banner with the translated offline message', () => {
    useConnectivityStore.setState({ status: 'offline' });
    renderBanner();
    const el = screen.getByRole('status');
    expect(el.getAttribute('data-variant')).toBe('error');
    expect(el.textContent).toContain(en.offline.offline.title);
  });

  it('shows a dead-count link to /sync/conflicts', () => {
    useConnectivityStore.setState({ status: 'offline' });
    useSyncStore.setState({ deadCount: 2 });
    renderBanner();
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/sync/conflicts');
  });
});
