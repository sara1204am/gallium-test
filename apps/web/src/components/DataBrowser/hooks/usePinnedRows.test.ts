// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePinnedRows } from './usePinnedRows';

const fetchMock = vi.fn();

function ok(body: unknown) {
  return { ok: true, json: async () => body } as unknown as Response;
}
function fail() {
  return { ok: false, json: async () => null } as unknown as Response;
}

/** Resolve the initial GET list with the given rowIds (in order). */
function listResponse(rowIds: string[]) {
  return ok(rowIds.map((rowId, i) => ({ id: `p${i}`, rowId, position: i })));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function mountWith(initial: string[]) {
  fetchMock.mockResolvedValueOnce(listResponse(initial));
  const utils = renderHook(() => usePinnedRows('beneficiaries'));
  await waitFor(() => expect(utils.result.current.pinnedIds).toEqual(initial));
  fetchMock.mockClear();
  return utils;
}

function lastBody(): Record<string, unknown> {
  const call = fetchMock.mock.calls.at(-1);
  const init = call?.[1] as RequestInit | undefined;
  return JSON.parse(init?.body as string);
}
function lastInit(): RequestInit {
  return fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
}

describe('usePinnedRows', () => {
  it('lists pinned rows on mount, ordered by position', async () => {
    fetchMock.mockResolvedValueOnce(
      ok([
        { id: 'p1', rowId: 'b', position: 1 },
        { id: 'p0', rowId: 'a', position: 0 },
      ]),
    );
    const { result } = renderHook(() => usePinnedRows('beneficiaries'));
    await waitFor(() => expect(result.current.pinnedIds).toEqual(['a', 'b']));
    const url = fetchMock.mock.calls[0]?.[0] as string;
    expect(url).toBe('/api/pinned-rows?moduleId=beneficiaries');
  });

  it('pin adds optimistically and POSTs', async () => {
    const { result } = await mountWith(['a']);
    fetchMock.mockResolvedValueOnce(ok({ id: 'p1', rowId: 'b', position: 1 }));

    act(() => result.current.pin('b'));
    expect(result.current.pinnedIds).toEqual(['a', 'b']);

    const init = lastInit();
    expect(init.method).toBe('POST');
    expect(lastBody()).toEqual({ moduleId: 'beneficiaries', rowId: 'b' });
    expect(result.current.isPinned('b')).toBe(true);
  });

  it('rolls back a failed pin', async () => {
    const { result } = await mountWith(['a']);
    fetchMock.mockResolvedValueOnce(fail());

    act(() => result.current.pin('b'));
    expect(result.current.pinnedIds).toEqual(['a', 'b']);
    await waitFor(() => expect(result.current.pinnedIds).toEqual(['a']));
  });

  it('unpin removes optimistically and DELETEs', async () => {
    const { result } = await mountWith(['a', 'b']);
    fetchMock.mockResolvedValueOnce(ok({ ok: true }));

    act(() => result.current.unpin('a'));
    expect(result.current.pinnedIds).toEqual(['b']);

    expect(lastInit().method).toBe('DELETE');
    expect(lastBody()).toEqual({ moduleId: 'beneficiaries', rowId: 'a' });
  });

  it('rolls back a failed unpin', async () => {
    const { result } = await mountWith(['a', 'b']);
    fetchMock.mockResolvedValueOnce(fail());

    act(() => result.current.unpin('a'));
    expect(result.current.pinnedIds).toEqual(['b']);
    await waitFor(() => expect(result.current.pinnedIds).toEqual(['a', 'b']));
  });

  it('move reorders optimistically and PATCHes orderedRowIds', async () => {
    const { result } = await mountWith(['a', 'b', 'c']);
    fetchMock.mockResolvedValueOnce(ok({ ok: true }));

    act(() => result.current.move('a', 1));
    expect(result.current.pinnedIds).toEqual(['b', 'a', 'c']);

    expect(lastInit().method).toBe('PATCH');
    expect(lastBody()).toEqual({
      moduleId: 'beneficiaries',
      orderedRowIds: ['b', 'a', 'c'],
    });
  });

  it('rolls back a failed move', async () => {
    const { result } = await mountWith(['a', 'b', 'c']);
    fetchMock.mockResolvedValueOnce(fail());

    act(() => result.current.move('c', -1));
    expect(result.current.pinnedIds).toEqual(['a', 'c', 'b']);
    await waitFor(() => expect(result.current.pinnedIds).toEqual(['a', 'b', 'c']));
  });

  it('move is a no-op at the boundaries (no fetch)', async () => {
    const { result } = await mountWith(['a', 'b']);
    act(() => result.current.move('a', -1));
    expect(result.current.pinnedIds).toEqual(['a', 'b']);
    act(() => result.current.move('b', 1));
    expect(result.current.pinnedIds).toEqual(['a', 'b']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignores duplicate pins (no second POST)', async () => {
    const { result } = await mountWith(['a']);
    act(() => result.current.pin('a'));
    expect(result.current.pinnedIds).toEqual(['a']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enforces the 50-pin soft cap', async () => {
    const initial = Array.from({ length: 50 }, (_, i) => `r${i}`);
    const { result } = await mountWith(initial);
    act(() => result.current.pin('overflow'));
    expect(result.current.pinnedIds).toHaveLength(50);
    expect(result.current.isPinned('overflow')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
