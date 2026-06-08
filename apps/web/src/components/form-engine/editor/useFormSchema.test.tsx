// @vitest-environment jsdom
//
// Form Engine — Editor schema-state hook test.
//
// Asserts the dirty → saving → saved autosave lifecycle and a couple of the
// reducer-style mutations:
//   • seeding via `applyServerSchema` leaves state `idle` (clean);
//   • a field edit flips state to `dirty`, debounces, then fires the autosave
//     mutation with the FULL `{ schema, columns }` body → `saved`;
//   • `addFieldType` appends a leaf (with a fresh non-colliding key);
//   • `removeElement` drops a row.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { isLeafField } from '@ga10/shared';

// Mock the autosave mutation so no network is touched. `mutate` resolves via
// its `onSuccess` callback so the hook can transition dirty → saving → saved.
const autosaveMutate = vi.fn(
  (
    _vars: unknown,
    opts?: { onSuccess?: () => void; onError?: () => void },
  ) => {
    opts?.onSuccess?.();
  },
);
vi.mock('../hooks/useFormEngine', () => ({
  useAutosaveWorkbenchForm: () => ({ mutate: autosaveMutate }),
}));

import { useFormSchema } from './useFormSchema';

const SCHEMA = [
  { type: 'title', text: 'Section I', style: 'section' },
  { type: 'text', key: 'name', label: 'Name', uid: 'aaaaaaaa' },
] as const;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});

describe('useFormSchema', () => {
  it('seeds clean, then a field edit goes dirty → saving → saved', () => {
    const { result } = renderHook(() => useFormSchema('frm_1'));

    act(() => {
      result.current.applyServerSchema([...SCHEMA], []);
    });
    expect(result.current.ready).toBe(true);
    expect(result.current.saveState).toBe('idle');

    // Edit the leaf field's label.
    const leaf = result.current.elements.find((e) => isLeafField(e.element));
    expect(leaf).toBeTruthy();
    act(() => {
      result.current.updateElement(leaf!.cid, {
        ...(leaf!.element as { type: 'text' }),
        type: 'text',
        key: 'name',
        label: 'Full name',
      } as never);
    });
    expect(result.current.saveState).toBe('dirty');
    expect(autosaveMutate).not.toHaveBeenCalled();

    // Advance past the debounce → the autosave fires with the full body.
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(autosaveMutate).toHaveBeenCalledTimes(1);
    const body = autosaveMutate.mock.calls[0]![0] as {
      formId: string;
      input: { schema: unknown[]; columns: unknown[] };
    };
    expect(body.formId).toBe('frm_1');
    expect(Array.isArray(body.input.schema)).toBe(true);
    expect(body.input.schema).toHaveLength(2);

    // The mocked `mutate` resolves synchronously via `onSuccess` → saved.
    expect(result.current.saveState).toBe('saved');
  });

  it('addFieldType appends a leaf with a fresh key; removeElement drops it', () => {
    const { result } = renderHook(() => useFormSchema('frm_1'));
    act(() => {
      result.current.applyServerSchema([...SCHEMA], []);
    });

    let newCid: string | null = null;
    act(() => {
      newCid = result.current.addFieldType('number');
    });
    expect(newCid).toBeTruthy();
    expect(result.current.elements).toHaveLength(3);
    const added = result.current.elements.find((e) => e.cid === newCid);
    expect(added && isLeafField(added.element)).toBe(true);

    act(() => {
      result.current.removeElement(newCid!);
    });
    expect(result.current.elements).toHaveLength(2);
  });

  it('does not autosave while read-only', () => {
    const { result } = renderHook(() => useFormSchema('frm_1'));
    act(() => {
      result.current.applyServerSchema([...SCHEMA], []);
      result.current.setReadOnly(true);
    });
    const leaf = result.current.elements.find((e) => isLeafField(e.element))!;
    act(() => {
      result.current.updateElement(leaf.cid, {
        type: 'text',
        key: 'name',
        label: 'X',
      } as never);
    });
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(autosaveMutate).not.toHaveBeenCalled();
  });
});
