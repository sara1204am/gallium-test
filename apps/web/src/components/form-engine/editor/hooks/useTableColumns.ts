'use client';

// Form Engine editor — table-columns state hook.
//
// GA10 TASK 3 (Form Builder Table Column Management). Pure, stateless API
// over the workbench form's `columns: TableColumnDef[]` array. The host
// editor owns the canonical state via `useFormSchema`; this hook simply
// provides validated mutators and impact-analysis helpers.
//
// IMPORTANT: this hook never mutates `fields`. When a column type changes
// or a column is removed, callers receive the list of affected leaf fields
// (denormalised from `linkedFieldKeys`) so they can cascade through their
// own field-state owner — typically by calling `onUnlinkFields` on the
// panel, which in turn talks to `useFormSchema.updateElement`.

import { useCallback, useMemo } from 'react';
import {
  isLeafField,
  type ColumnType,
  type FieldElement,
  type TableColumnDef,
} from '@ga10/shared';

/**
 * Column names that collide with form-response fixed columns or system
 * timestamps. A new column name must NOT match any of these (case-insensitive).
 */
export const RESERVED_COLUMN_NAMES: ReadonlySet<string> = new Set([
  'id',
  'createdat',
  'updatedat',
  'deletedat',
  'formid',
  'formdefinitionid',
  'userid',
  'submittedby',
  'submittedat',
  'ipaddress',
  'values',
]);

/** Result variants returned by the validating mutators. */
export type AddColumnResult =
  | { ok: true }
  | { ok: false; error: 'empty' | 'reserved' | 'duplicate' };
export type RenameColumnResult = AddColumnResult;

/** A leaf field that was linked to a column undergoing a type-change or delete. */
export interface AffectedField {
  key: string;
  label: string;
}

export interface UseTableColumnsArgs {
  columns: TableColumnDef[];
  /** Read-only — used for reserved-name collision and affected-field lookup. */
  fields: FieldElement[];
  /** Called whenever columns change. The host persists via `useFormSchema`. */
  onColumnsChange: (next: TableColumnDef[]) => void;
  /** Optional toast notifier from the editor's Toast ref. */
  notify?: (
    severity: 'success' | 'info' | 'warn' | 'error',
    summary: string,
    detail?: string,
  ) => void;
}

export interface UseTableColumnsResult {
  /** Validate then append a column. Returns `{ok:true}` or an error code. */
  addColumn(name: string, type: ColumnType): AddColumnResult;
  /** Validate then rename. Idempotent if the new name equals the existing one. */
  renameColumn(id: string, name: string): RenameColumnResult;
  /**
   * Update a column's `type`. Returns the leaf fields currently bound to it
   * so the caller can prompt the user before committing — this hook does NOT
   * mutate `fields` itself.
   */
  changeColumnType(
    id: string,
    type: ColumnType,
  ): { affectedFields: AffectedField[] };
  /**
   * Remove a column from the list. Returns the affected leaf fields so the
   * caller can clear `linkedColumnKey` on each via its own field-state owner.
   * This hook does NOT mutate `fields`.
   */
  removeColumn(id: string): { affectedFields: AffectedField[] };
  /** Standalone validator (used by the panel for inline feedback). */
  validateName(
    name: string,
    excludeId?: string,
  ): 'empty' | 'reserved' | 'duplicate' | null;
}

/**
 * Manage validated table-column mutations for one workbench form.
 *
 * The hook holds no internal state — every mutation is funnelled through
 * `onColumnsChange`. The host (`FormEngineEditor`) is responsible for
 * pushing the next array into `useFormSchema`'s columns slot, which in
 * turn snapshots into the undo stack.
 */
export function useTableColumns(args: UseTableColumnsArgs): UseTableColumnsResult {
  const { columns, fields, onColumnsChange, notify } = args;

  /** Reverse-index: key -> label for affected-field denormalisation. */
  const labelByKey = useMemo(() => {
    const m = new Map<string, string>();
    for (const el of fields) {
      if (isLeafField(el)) m.set(el.key, el.label || el.key);
    }
    return m;
  }, [fields]);

  /** Build the affected-field list for a given column. */
  const resolveAffected = useCallback(
    (linkedFieldKeys: readonly string[]): AffectedField[] =>
      linkedFieldKeys.map((key) => ({
        key,
        label: labelByKey.get(key) ?? key,
      })),
    [labelByKey],
  );

  const validateName = useCallback(
    (name: string, excludeId?: string): 'empty' | 'reserved' | 'duplicate' | null => {
      const trimmed = name.trim();
      if (trimmed.length === 0) return 'empty';
      const lower = trimmed.toLowerCase();
      if (RESERVED_COLUMN_NAMES.has(lower)) return 'reserved';
      for (const el of fields) {
        if (isLeafField(el) && el.key.toLowerCase() === lower) return 'reserved';
      }
      const duplicate = columns.some(
        (c) => c.id !== excludeId && c.name.trim().toLowerCase() === lower,
      );
      if (duplicate) return 'duplicate';
      return null;
    },
    [columns, fields],
  );

  const addColumn = useCallback(
    (name: string, type: ColumnType): AddColumnResult => {
      const err = validateName(name);
      if (err) return { ok: false, error: err };
      const next: TableColumnDef[] = [
        ...columns,
        {
          id:
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `col-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          name: name.trim(),
          type,
          linkedFieldKeys: [],
        },
      ];
      onColumnsChange(next);
      return { ok: true };
    },
    [columns, onColumnsChange, validateName],
  );

  const renameColumn = useCallback(
    (id: string, name: string): RenameColumnResult => {
      const target = columns.find((c) => c.id === id);
      if (!target) return { ok: false, error: 'duplicate' };
      const trimmed = name.trim();
      // Idempotent: no-op if unchanged.
      if (trimmed === target.name) return { ok: true };
      const err = validateName(name, id);
      if (err) return { ok: false, error: err };
      const next = columns.map((c) =>
        c.id === id ? { ...c, name: trimmed } : c,
      );
      onColumnsChange(next);
      return { ok: true };
    },
    [columns, onColumnsChange, validateName],
  );

  const changeColumnType = useCallback(
    (id: string, type: ColumnType): { affectedFields: AffectedField[] } => {
      const target = columns.find((c) => c.id === id);
      if (!target) return { affectedFields: [] };
      const affected = resolveAffected(target.linkedFieldKeys);
      const next = columns.map((c) => (c.id === id ? { ...c, type } : c));
      onColumnsChange(next);
      if (notify && affected.length > 0) {
        notify(
          'warn',
          'Column type changed',
          `${affected.length} field(s) linked to this column may be affected.`,
        );
      }
      return { affectedFields: affected };
    },
    [columns, notify, onColumnsChange, resolveAffected],
  );

  const removeColumn = useCallback(
    (id: string): { affectedFields: AffectedField[] } => {
      const target = columns.find((c) => c.id === id);
      if (!target) return { affectedFields: [] };
      const affected = resolveAffected(target.linkedFieldKeys);
      const next = columns.filter((c) => c.id !== id);
      onColumnsChange(next);
      return { affectedFields: affected };
    },
    [columns, onColumnsChange, resolveAffected],
  );

  return { addColumn, renameColumn, changeColumnType, removeColumn, validateName };
}
