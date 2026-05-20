// @vitest-environment jsdom
//
// GA10 TASK 3 — unit tests for `useTableColumns`.
//
// Asserts:
//  1. `addColumn` rejects empty / reserved / duplicate names; accepts valid.
//  2. `renameColumn` validates the same way and is idempotent on no-op.
//  3. `changeColumnType` returns affected fields denormalised from
//     `linkedFieldKeys` (and emits a warn-toast when there are any).
//  4. `removeColumn` returns affected fields and removes the column —
//     it never mutates `fields` (cascade is the caller's job).
//  5. `validateName` returns the correct discriminator.

import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { FieldElement, TableColumnDef } from '@ga10/shared';
import { useTableColumns } from './useTableColumns';

const FIELDS: FieldElement[] = [
  { type: 'text', key: 'first_name', label: 'forms.first_name' },
  { type: 'text', key: 'last_name', label: 'forms.last_name' },
  { type: 'number', key: 'age', label: 'forms.age' },
];

const BASE_COLUMNS: TableColumnDef[] = [
  { id: 'col-1', name: 'Full Name', type: 'text', linkedFieldKeys: ['first_name', 'last_name'] },
  { id: 'col-2', name: 'Age', type: 'number', linkedFieldKeys: [] },
];

describe('useTableColumns — addColumn', () => {
  it('rejects an empty name', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.addColumn>;
    act(() => {
      res = result.current.addColumn('   ', 'text');
    });
    expect(res).toEqual({ ok: false, error: 'empty' });
    expect(onColumnsChange).not.toHaveBeenCalled();
  });

  it('rejects a reserved name (case-insensitive)', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.addColumn>;
    act(() => {
      res = result.current.addColumn('ID', 'text');
    });
    expect(res).toEqual({ ok: false, error: 'reserved' });
    expect(onColumnsChange).not.toHaveBeenCalled();
  });

  it('rejects a name colliding with a leaf-field key', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.addColumn>;
    act(() => {
      res = result.current.addColumn('first_name', 'text');
    });
    expect(res).toEqual({ ok: false, error: 'reserved' });
  });

  it('rejects a duplicate name (case-insensitive)', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.addColumn>;
    act(() => {
      res = result.current.addColumn('full name', 'text');
    });
    expect(res).toEqual({ ok: false, error: 'duplicate' });
    expect(onColumnsChange).not.toHaveBeenCalled();
  });

  it('appends a valid column with an id, type, and empty linkedFieldKeys', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.addColumn>;
    act(() => {
      res = result.current.addColumn('Notes', 'text');
    });
    expect(res).toEqual({ ok: true });
    expect(onColumnsChange).toHaveBeenCalledTimes(1);
    const next = onColumnsChange.mock.calls[0]?.[0] as TableColumnDef[];
    expect(next).toHaveLength(3);
    const added = next[2]!;
    expect(added.name).toBe('Notes');
    expect(added.type).toBe('text');
    expect(added.linkedFieldKeys).toEqual([]);
    expect(typeof added.id).toBe('string');
    expect(added.id.length).toBeGreaterThan(0);
  });
});

describe('useTableColumns — renameColumn', () => {
  it('rejects a duplicate name against another column', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.renameColumn>;
    act(() => {
      res = result.current.renameColumn('col-2', 'Full Name');
    });
    expect(res).toEqual({ ok: false, error: 'duplicate' });
    expect(onColumnsChange).not.toHaveBeenCalled();
  });

  it('rejects an empty name', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.renameColumn>;
    act(() => {
      res = result.current.renameColumn('col-1', '   ');
    });
    expect(res).toEqual({ ok: false, error: 'empty' });
  });

  it('is idempotent when the name is unchanged', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.renameColumn>;
    act(() => {
      res = result.current.renameColumn('col-1', 'Full Name');
    });
    expect(res).toEqual({ ok: true });
    expect(onColumnsChange).not.toHaveBeenCalled();
  });

  it('mutates only the targeted column on the happy path', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    act(() => {
      result.current.renameColumn('col-1', 'Display Name');
    });
    const next = onColumnsChange.mock.calls[0]?.[0] as TableColumnDef[];
    expect(next).toEqual([
      { ...BASE_COLUMNS[0], name: 'Display Name' },
      BASE_COLUMNS[1],
    ]);
  });
});

describe('useTableColumns — changeColumnType', () => {
  it('returns affected fields denormalised from linkedFieldKeys', () => {
    const onColumnsChange = vi.fn();
    const notify = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({
        columns: BASE_COLUMNS,
        fields: FIELDS,
        onColumnsChange,
        notify,
      }),
    );
    let res!: ReturnType<typeof result.current.changeColumnType>;
    act(() => {
      res = result.current.changeColumnType('col-1', 'select');
    });
    expect(res.affectedFields).toEqual([
      { key: 'first_name', label: 'forms.first_name' },
      { key: 'last_name', label: 'forms.last_name' },
    ]);
    expect(onColumnsChange).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      'warn',
      'Column type changed',
      expect.stringContaining('2 field'),
    );
  });

  it('returns an empty list when the column has no linked fields and skips the toast', () => {
    const onColumnsChange = vi.fn();
    const notify = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({
        columns: BASE_COLUMNS,
        fields: FIELDS,
        onColumnsChange,
        notify,
      }),
    );
    let res!: ReturnType<typeof result.current.changeColumnType>;
    act(() => {
      res = result.current.changeColumnType('col-2', 'text');
    });
    expect(res.affectedFields).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('useTableColumns — removeColumn', () => {
  it('returns affected fields and removes the column', () => {
    const onColumnsChange = vi.fn();
    const { result, rerender } = renderHook(
      (props: { columns: TableColumnDef[] }) =>
        useTableColumns({
          columns: props.columns,
          fields: FIELDS,
          onColumnsChange,
        }),
      { initialProps: { columns: BASE_COLUMNS } },
    );
    let res!: ReturnType<typeof result.current.removeColumn>;
    act(() => {
      res = result.current.removeColumn('col-1');
    });
    expect(res.affectedFields).toHaveLength(2);
    expect(res.affectedFields[0]?.key).toBe('first_name');
    const next = onColumnsChange.mock.calls[0]?.[0] as TableColumnDef[];
    expect(next.map((c) => c.id)).toEqual(['col-2']);

    // After the host re-renders with the updated columns, the hook reflects it.
    rerender({ columns: next });
    expect(result.current.validateName('Full Name')).toBe(null);
  });

  it('returns an empty affected list when the id does not match', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    let res!: ReturnType<typeof result.current.removeColumn>;
    act(() => {
      res = result.current.removeColumn('does-not-exist');
    });
    expect(res.affectedFields).toEqual([]);
    expect(onColumnsChange).not.toHaveBeenCalled();
  });
});

describe('useTableColumns — validateName', () => {
  it('returns the correct discriminator for each case', () => {
    const onColumnsChange = vi.fn();
    const { result } = renderHook(() =>
      useTableColumns({ columns: BASE_COLUMNS, fields: FIELDS, onColumnsChange }),
    );
    expect(result.current.validateName('')).toBe('empty');
    expect(result.current.validateName('  ')).toBe('empty');
    expect(result.current.validateName('createdAt')).toBe('reserved');
    expect(result.current.validateName('age')).toBe('reserved'); // collides with a leaf-field key
    expect(result.current.validateName('Full Name')).toBe('duplicate');
    // Excluding the own id makes renaming to the same name valid.
    expect(result.current.validateName('Full Name', 'col-1')).toBe(null);
    expect(result.current.validateName('Brand new')).toBe(null);
  });
});
