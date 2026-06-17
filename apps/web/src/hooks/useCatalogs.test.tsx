// @vitest-environment jsdom
/**
 * `useCatalogs` — per-code catalog loader.
 *
 * Covers:
 *  1. Resolves catalog CODES to their items via the catalog id.
 *  2. Only fetches items for the requested codes (not the whole catalog list).
 *  3. Reuses the cache across hooks — a code already loaded does not refetch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const listCatalogs = vi.fn();
const listItems = vi.fn();

vi.mock('@/lib/api/catalog', () => ({
  listCatalogs: (...args: unknown[]) => listCatalogs(...args),
  listItems: (...args: unknown[]) => listItems(...args),
}));

import { useCatalogs } from './useCatalogs';

const CATALOGS = [
  { id: 'cat_g', code: 'GENDER' },
  { id: 'cat_c', code: 'CITY' },
];
const ITEMS: Record<string, Array<{ id: string; code: string }>> = {
  cat_g: [{ id: 'i1', code: 'M' }],
  cat_c: [{ id: 'i2', code: 'LPB' }],
};

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe('useCatalogs', () => {
  beforeEach(() => {
    listCatalogs.mockReset().mockResolvedValue(CATALOGS);
    listItems.mockReset().mockImplementation((catalogId: string) => Promise.resolve(ITEMS[catalogId] ?? []));
  });
  afterEach(cleanup);

  it('resolves requested codes to their items and only fetches those codes', async () => {
    const wrapper = makeWrapper();
    const { result } = renderHook(() => useCatalogs(['GENDER']), { wrapper });

    await waitFor(() => expect(result.current.byCode.GENDER).toBeDefined());

    expect(result.current.byCode.GENDER).toEqual(ITEMS.cat_g);
    expect(result.current.byCode.CITY).toBeUndefined();
    // Only the requested code's items were fetched.
    expect(listItems).toHaveBeenCalledTimes(1);
    expect(listItems).toHaveBeenCalledWith('cat_g', { activeOnly: true });
  });

  it('reuses the cache — a second hook for the same code does not refetch', async () => {
    const wrapper = makeWrapper();
    const { result, rerender } = renderHook(({ codes }: { codes: string[] }) => useCatalogs(codes), {
      wrapper,
      initialProps: { codes: ['GENDER'] },
    });
    await waitFor(() => expect(result.current.byCode.GENDER).toBeDefined());
    expect(listItems).toHaveBeenCalledTimes(1);

    // Re-render asking for the same code again — served from cache (staleTime Infinity).
    rerender({ codes: ['GENDER'] });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(listItems).toHaveBeenCalledTimes(1);
  });
});
