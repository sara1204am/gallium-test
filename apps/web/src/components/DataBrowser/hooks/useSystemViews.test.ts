// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSystemViews } from './useSystemViews';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, ok = true) {
  return {
    ok,
    json: async () => body,
  } as unknown as Response;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSystemViews', () => {
  it('requests the right URL with moduleId and role, and maps the row', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: 'sv1',
        moduleId: 'beneficiaries',
        role: 'admin',
        priority: 10,
        name: 'Admin default',
        filters: { status: 'active' },
        sort: { field: 'name', dir: 'asc' },
        hiddenColumns: ['ssn'],
        isLocked: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const { result } = renderHook(() => useSystemViews('beneficiaries', 'admin'));

    await waitFor(() => expect(result.current.loading).toBe(false));

    const url = fetchMock.mock.calls[0]?.[0] as string;
    expect(url).toContain('/api/system-browser-views?');
    expect(url).toContain('moduleId=beneficiaries');
    expect(url).toContain('role=admin');

    expect(result.current.systemView).toEqual({
      id: 'sv1',
      name: 'Admin default',
      filters: { status: 'active' },
      sort: { field: 'name', dir: 'asc' },
      hiddenColumns: ['ssn'],
      isLocked: true,
    });
  });

  it('omits the role param when role is null', async () => {
    fetchMock.mockResolvedValue(jsonResponse(null));
    const { result } = renderHook(() => useSystemViews('beneficiaries', null));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const url = fetchMock.mock.calls[0]?.[0] as string;
    expect(url).not.toContain('role=');
  });

  it('returns null when the API returns null', async () => {
    fetchMock.mockResolvedValue(jsonResponse(null));
    const { result } = renderHook(() => useSystemViews('beneficiaries', 'admin'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.systemView).toBeNull();
  });

  it('returns null on a non-ok (404) response', async () => {
    fetchMock.mockResolvedValue(jsonResponse(null, false));
    const { result } = renderHook(() => useSystemViews('beneficiaries', 'admin'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.systemView).toBeNull();
  });

  it('re-fetches when moduleId or role change', async () => {
    fetchMock.mockResolvedValue(jsonResponse(null));
    const { result, rerender } = renderHook(
      ({ m, r }: { m: string; r: string | null }) => useSystemViews(m, r),
      { initialProps: { m: 'beneficiaries', r: 'admin' } },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    rerender({ m: 'cases', r: 'admin' });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    rerender({ m: 'cases', r: 'staff' });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  });
});
