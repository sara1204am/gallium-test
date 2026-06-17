// @vitest-environment jsdom
/**
 * `CatalogCacheSync` — headless catalog-cache invalidator.
 *
 * Covers:
 *  1. Invalidates catalog queries (and only those) on `catalog:changed`.
 *  2. Ignores unrelated WS events.
 *  3. Re-invalidates on reconnect (disconnected → connected).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { WsStatus } from '@/hooks/useWebSocket';

let captured: {
  onMessage?: (event: string, payload: unknown) => void;
  onStatusChange?: (status: WsStatus) => void;
} = {};

vi.mock('@/hooks/useWebSocket', () => ({
  useWebSocket: (opts: typeof captured) => {
    captured = opts;
    return { connected: true, status: 'connected', lastMessage: null };
  },
}));

import { CatalogCacheSync } from './CatalogCacheSync';

function setup() {
  captured = {};
  const client = new QueryClient();
  const invalidateSpy = vi.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  render(<CatalogCacheSync />, { wrapper });
  return { invalidateSpy };
}

function predicateOf(spy: { mock: { calls: unknown[][] } }) {
  const arg = spy.mock.calls.at(-1)?.[0] as { predicate: (q: { queryKey: unknown }) => boolean };
  return arg.predicate;
}

describe('CatalogCacheSync', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it('invalidates catalog queries on catalog:changed, scoped by the catalog predicate', () => {
    const { invalidateSpy } = setup();
    captured.onMessage?.('catalog:changed', { reason: 'update' });

    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    const predicate = predicateOf(invalidateSpy);
    expect(predicate({ queryKey: ['catalogs'] })).toBe(true);
    expect(predicate({ queryKey: ['beneficiary-catalogs'] })).toBe(true);
    expect(predicate({ queryKey: ['beneficiaries'] })).toBe(false);
  });

  it('ignores unrelated WS events', () => {
    const { invalidateSpy } = setup();
    captured.onMessage?.('notification:new', {});
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('re-invalidates on reconnect (disconnected → connected)', () => {
    const { invalidateSpy } = setup();
    captured.onStatusChange?.('disconnected');
    expect(invalidateSpy).not.toHaveBeenCalled();
    captured.onStatusChange?.('connected');
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
  });
});
