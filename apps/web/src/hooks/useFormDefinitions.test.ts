// @vitest-environment jsdom
/**
 * `useFormDefinitions` — offline-first form definition cache.
 *
 * Covers:
 *  1. Online → fetch succeeds, definition populated, Dexie write called.
 *  2. Offline → no fetch attempted; definition is served from the cache and
 *     `isOffline === true`.
 *  3. Stale path → `cachedAt` older than 5 min flips `isStale` to true.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createElement } from 'react';

const putFormDefinitionsMock = vi.fn(async (_records: unknown) => {});
const getCachedFormDefinitionMock = vi.fn(async (_formId: string) => undefined as unknown);

vi.mock('@/lib/db/offline-db', () => ({
  putFormDefinitions: (records: unknown) => putFormDefinitionsMock(records),
  getCachedFormDefinition: (formId: string) => getCachedFormDefinitionMock(formId),
}));

import { useFormDefinition } from './useFormDefinitions';

type Definition = {
  formId: string;
  version: number;
  schema: { code: string; title?: string; fields: never[] };
};

function makeDefinition(formId: string, version = 1): Definition {
  return { formId, version, schema: { code: formId, fields: [] } };
}

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client }, children);
  };
}

function setOnLine(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', {
    value,
    configurable: true,
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  putFormDefinitionsMock.mockReset();
  getCachedFormDefinitionMock.mockReset();
  // Default to online for the next test.
  setOnLine(true);
});

beforeEach(() => {
  setOnLine(true);
});

describe('useFormDefinition', () => {
  it('online → fetches the list, populates the definition, and writes to Dexie', async () => {
    const definition = makeDefinition('intake');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [definition] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    // Dexie returns the freshly cached row after the fetch settles.
    getCachedFormDefinitionMock.mockResolvedValue({
      formId: 'intake',
      definition,
      cachedAt: Date.now(),
    });

    const wrapper = makeWrapper();
    const { result } = renderHook(() => useFormDefinition('intake'), { wrapper });

    await waitFor(() => {
      expect(result.current.definition).toBeDefined();
    });

    expect(fetchSpy).toHaveBeenCalledWith('/api/forms/definitions', expect.any(Object));
    expect(putFormDefinitionsMock).toHaveBeenCalledWith([
      expect.objectContaining({ formId: 'intake', definition }),
    ]);
    expect(result.current.definition).toEqual(definition);
    expect(result.current.isOffline).toBe(false);
  });

  it('offline → does not fetch and surfaces the cached definition with isOffline=true', async () => {
    setOnLine(false);
    const definition = makeDefinition('intake');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    getCachedFormDefinitionMock.mockResolvedValue({
      formId: 'intake',
      definition,
      cachedAt: Date.now(),
    });

    const wrapper = makeWrapper();
    const { result } = renderHook(() => useFormDefinition('intake'), { wrapper });

    await waitFor(() => {
      expect(result.current.definition).toEqual(definition);
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(putFormDefinitionsMock).not.toHaveBeenCalled();
    expect(result.current.isOffline).toBe(true);
  });

  it('flags stale when cachedAt is older than 5 minutes', async () => {
    setOnLine(false);
    const definition = makeDefinition('intake');
    const sixMinAgo = Date.now() - 6 * 60_000;
    getCachedFormDefinitionMock.mockResolvedValue({
      formId: 'intake',
      definition,
      cachedAt: sixMinAgo,
    });

    const wrapper = makeWrapper();
    const { result } = renderHook(() => useFormDefinition('intake'), { wrapper });

    await waitFor(() => {
      expect(result.current.definition).toEqual(definition);
    });

    expect(result.current.isStale).toBe(true);
  });

  it('flips isOffline when the `offline` window event fires', async () => {
    const definition = makeDefinition('intake');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [definition] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    getCachedFormDefinitionMock.mockResolvedValue({
      formId: 'intake',
      definition,
      cachedAt: Date.now(),
    });

    const wrapper = makeWrapper();
    const { result } = renderHook(() => useFormDefinition('intake'), { wrapper });

    await waitFor(() => {
      expect(result.current.definition).toBeDefined();
    });

    act(() => {
      setOnLine(false);
      window.dispatchEvent(new Event('offline'));
    });

    await waitFor(() => {
      expect(result.current.isOffline).toBe(true);
    });
  });
});
