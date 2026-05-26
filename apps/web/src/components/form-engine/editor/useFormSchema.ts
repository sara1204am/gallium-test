'use client';

// Form Engine — Editor schema state hook (the heart of the screen).
//
// Owns the in-memory working copy of the form's `FieldElement[]` schema (wrapped
// as `EditorElement[]` with client-stable ids for list keys + drag handles) and
// the user-defined `ColumnDef[]`. Every structural edit goes through one of the
// reducer-style mutators here; each mutation:
//   1. updates the working copy (so the UI is instant), and
//   2. schedules a debounced FULL-schema autosave via `useAutosaveWorkbenchForm`
//      (the handler persists only the keys in the body, so `{ schema, columns }`
//      is a targeted save — the same path the Reviewer screen uses).
//
// Save status drives the toolbar pill: `dirty` (Unsaved) → `saving` → `saved`.
//
// Undo / redo are SERVER-authoritative (the wire keeps the per-field undo log):
// `applyServerSchema` re-seeds the working copy from a fresh server fetch after
// an undo/redo/restore, replacing local history with the canonical state.
//
// The QA-coverage block is authoring-only metadata (spec §6.4 note) — it is not
// on the wire, so it lives in a parallel record keyed by field `uid`/`cid`.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isLeafField,
  type ColumnDef,
  type FieldElement,
  type FormEngineFieldType,
  type LeafField,
} from '@ga10/shared';
import { useAutosaveWorkbenchForm } from '../hooks/useFormEngine';
import {
  cloneElement,
  collectKeys,
  generateUid,
  makeLeafField,
  makeSectionSentinel,
  nextCid,
  toEditorElements,
  toSchema,
  uniqueCopyKey,
  type EditorElement,
} from './field-element';
import { emptyQaBlock, type QaBlock } from './qa-coverage';

/** Toolbar save-state machine. */
export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const AUTOSAVE_DELAY = 700;

export interface UseFormSchemaResult {
  /** The working field list (with client ids) — the list/structure source. */
  elements: EditorElement[];
  /** User-defined columns. */
  columns: ColumnDef[];
  /** Save-state for the toolbar pill. */
  saveState: SaveState;
  /** True once the working copy has been seeded from a loaded form. */
  ready: boolean;
  /** Whether editing is locked (historical read-only preview). */
  readOnly: boolean;
  setReadOnly: (next: boolean) => void;

  // Field mutations ───────────────────────────────────────────────────────────
  addFieldType: (type: FormEngineFieldType) => string | null;
  addSection: () => string | null;
  /**
   * Append AI-generated `FieldElement[]` to the end of the schema. Leaf keys
   * are de-duplicated against the existing key set, and leaf fields get a fresh
   * `uid`. Returns the cid of the first appended element (for selection).
   */
  appendElements: (incoming: FieldElement[]) => string | null;
  updateElement: (cid: string, next: FieldElement) => void;
  duplicateElement: (cid: string) => void;
  removeElement: (cid: string) => void;
  moveElement: (cid: string, direction: -1 | 1) => void;
  reorder: (fromCid: string, toCid: string) => void;

  // Column mutations ────────────────────────────────────────────────────────────
  addColumn: (name: string, type: ColumnDef['type']) => void;
  updateColumn: (id: string, patch: Partial<ColumnDef>) => void;
  removeColumn: (id: string) => void;

  // QA coverage (editor-local) ──────────────────────────────────────────────────
  getQa: (cid: string) => QaBlock;
  setQa: (cid: string, next: QaBlock) => void;

  /** Re-seed the working copy from a server fetch (undo/redo/restore). */
  applyServerSchema: (schema: FieldElement[], columns: ColumnDef[]) => void;
  /** Force an immediate flush of any pending autosave (e.g. before snapshot). */
  flush: () => void;
}

export function useFormSchema(
  formId: string | null,
  options: { onSaveError?: () => void } = {},
): UseFormSchemaResult {
  const autosave = useAutosaveWorkbenchForm();
  const { onSaveError } = options;

  const [elements, setElements] = useState<EditorElement[]>([]);
  const [columns, setColumns] = useState<ColumnDef[]>([]);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [ready, setReady] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  // QA blocks keyed by client id (parallel, authoring-only).
  const [qaByCid, setQaByCid] = useState<Record<string, QaBlock>>({});

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Snapshot of the latest working state so a debounced flush sends fresh data.
  const pendingRef = useRef<{ schema: FieldElement[]; columns: ColumnDef[] } | null>(
    null,
  );

  const doSave = useCallback(() => {
    if (!formId || !pendingRef.current) return;
    const payload = pendingRef.current;
    pendingRef.current = null;
    setSaveState('saving');
    autosave.mutate(
      { formId, input: { schema: payload.schema, columns: payload.columns } },
      {
        onSuccess: () =>
          setSaveState((s) => (s === 'saving' ? 'saved' : s)),
        onError: () => {
          setSaveState('error');
          onSaveError?.();
        },
      },
    );
  }, [autosave, formId, onSaveError]);

  const scheduleSave = useCallback(
    (nextElements: EditorElement[], nextColumns: ColumnDef[]) => {
      if (readOnly) return;
      pendingRef.current = {
        schema: toSchema(nextElements),
        columns: nextColumns,
      };
      setSaveState('dirty');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(doSave, AUTOSAVE_DELAY);
    },
    [doSave, readOnly],
  );

  const flush = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    doSave();
  }, [doSave]);

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );

  // Re-seed the working copy from a server schema (initial load / undo / redo /
  // restore). Resets save state — the canonical state is now in sync.
  const applyServerSchema = useCallback(
    (schema: FieldElement[], cols: ColumnDef[]) => {
      const seeded = toEditorElements(schema);
      setElements(seeded);
      setColumns(cols);
      // Seed an empty QA block per leaf (keyed by cid).
      const qa: Record<string, QaBlock> = {};
      for (const el of seeded) {
        if (isLeafField(el.element)) qa[el.cid] = emptyQaBlock();
      }
      setQaByCid(qa);
      setReady(true);
      setSaveState('idle');
      pendingRef.current = null;
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    [],
  );

  // ── Helpers shared by mutators ───────────────────────────────────────────────
  const commit = useCallback(
    (nextElements: EditorElement[], nextColumns: ColumnDef[] = columns) => {
      setElements(nextElements);
      if (nextColumns !== columns) setColumns(nextColumns);
      scheduleSave(nextElements, nextColumns);
    },
    [columns, scheduleSave],
  );

  // ── Field mutations ──────────────────────────────────────────────────────────
  const addFieldType = useCallback(
    (type: FormEngineFieldType): string | null => {
      if (readOnly) return null;
      const cid = nextCid();
      const field = makeLeafField(type, collectKeys(elements));
      const row: EditorElement = { cid, element: field };
      const next = [...elements, row];
      setQaByCid((prev) => ({ ...prev, [cid]: emptyQaBlock() }));
      commit(next);
      return cid;
    },
    [commit, elements, readOnly],
  );

  const addSection = useCallback((): string | null => {
    if (readOnly) return null;
    const cid = nextCid();
    const row: EditorElement = { cid, element: makeSectionSentinel() };
    commit([...elements, row]);
    return cid;
  }, [commit, elements, readOnly]);

  const appendElements = useCallback(
    (incoming: FieldElement[]): string | null => {
      if (readOnly || incoming.length === 0) return null;
      const keys = collectKeys(elements);
      const rows: EditorElement[] = [];
      const newQa: Record<string, QaBlock> = {};
      for (const raw of incoming) {
        const cid = nextCid();
        let element = raw;
        if (isLeafField(raw)) {
          // De-duplicate the leaf key against the live set + already-appended.
          let key = raw.key;
          if (keys.has(key)) key = uniqueCopyKey(key, keys);
          keys.add(key);
          element = { ...raw, key, uid: generateUid() };
          newQa[cid] = emptyQaBlock();
        }
        rows.push({ cid, element });
      }
      if (Object.keys(newQa).length > 0) {
        setQaByCid((prev) => ({ ...prev, ...newQa }));
      }
      commit([...elements, ...rows]);
      return rows[0]?.cid ?? null;
    },
    [commit, elements, readOnly],
  );

  const updateElement = useCallback(
    (cid: string, next: FieldElement) => {
      if (readOnly) return;
      commit(elements.map((e) => (e.cid === cid ? { ...e, element: next } : e)));
    },
    [commit, elements, readOnly],
  );

  const duplicateElement = useCallback(
    (cid: string) => {
      if (readOnly) return;
      const idx = elements.findIndex((e) => e.cid === cid);
      const src = elements[idx];
      if (idx < 0 || !src) return;
      const clone = cloneElement(src.element);
      const newCid = nextCid();
      if (isLeafField(clone)) {
        const keys = collectKeys(elements);
        clone.key = uniqueCopyKey(clone.key, keys);
        // A duplicate is a NEW field identity.
        clone.uid = undefined;
        setQaByCid((prev) => ({ ...prev, [newCid]: emptyQaBlock() }));
      }
      const next = [
        ...elements.slice(0, idx + 1),
        { cid: newCid, element: clone },
        ...elements.slice(idx + 1),
      ];
      commit(next);
    },
    [commit, elements, readOnly],
  );

  const removeElement = useCallback(
    (cid: string) => {
      if (readOnly) return;
      commit(elements.filter((e) => e.cid !== cid));
      setQaByCid((prev) => {
        const { [cid]: _drop, ...rest } = prev;
        return rest;
      });
    },
    [commit, elements, readOnly],
  );

  const moveElement = useCallback(
    (cid: string, direction: -1 | 1) => {
      if (readOnly) return;
      const idx = elements.findIndex((e) => e.cid === cid);
      if (idx < 0) return;
      const target = idx + direction;
      if (target < 0 || target >= elements.length) return;
      const next = elements.slice();
      const [moved] = next.splice(idx, 1);
      if (!moved) return;
      next.splice(target, 0, moved);
      commit(next);
    },
    [commit, elements, readOnly],
  );

  const reorder = useCallback(
    (fromCid: string, toCid: string) => {
      if (readOnly || fromCid === toCid) return;
      const from = elements.findIndex((e) => e.cid === fromCid);
      const to = elements.findIndex((e) => e.cid === toCid);
      if (from < 0 || to < 0) return;
      const next = elements.slice();
      const [moved] = next.splice(from, 1);
      if (!moved) return;
      next.splice(to, 0, moved);
      commit(next);
    },
    [commit, elements, readOnly],
  );

  // ── Column mutations ──────────────────────────────────────────────────────────
  const addColumn = useCallback(
    (name: string, type: ColumnDef['type']) => {
      if (readOnly) return;
      const col: ColumnDef = {
        id: `col_${nextCid()}`,
        name: name.trim(),
        type,
        linkedFieldKeys: [],
      };
      const next = [...columns, col];
      setColumns(next);
      scheduleSave(elements, next);
    },
    [columns, elements, readOnly, scheduleSave],
  );

  const updateColumn = useCallback(
    (id: string, patch: Partial<ColumnDef>) => {
      if (readOnly) return;
      const next = columns.map((c) => (c.id === id ? { ...c, ...patch } : c));
      setColumns(next);
      scheduleSave(elements, next);
    },
    [columns, elements, readOnly, scheduleSave],
  );

  const removeColumn = useCallback(
    (id: string) => {
      if (readOnly) return;
      const next = columns.filter((c) => c.id !== id);
      setColumns(next);
      // Unlink any field bound to the removed column.
      const cleared = elements.map((e) => {
        if (isLeafField(e.element) && e.element.linkedColumnKey === id) {
          const { linkedColumnKey: _drop, ...rest } = e.element as LeafField;
          return { ...e, element: rest as FieldElement };
        }
        return e;
      });
      setElements(cleared);
      scheduleSave(cleared, next);
    },
    [columns, elements, readOnly, scheduleSave],
  );

  // ── QA coverage (editor-local) ────────────────────────────────────────────────
  const getQa = useCallback(
    (cid: string): QaBlock => qaByCid[cid] ?? emptyQaBlock(),
    [qaByCid],
  );
  const setQa = useCallback((cid: string, next: QaBlock) => {
    setQaByCid((prev) => ({ ...prev, [cid]: next }));
  }, []);

  return useMemo(
    () => ({
      elements,
      columns,
      saveState,
      ready,
      readOnly,
      setReadOnly,
      addFieldType,
      addSection,
      appendElements,
      updateElement,
      duplicateElement,
      removeElement,
      moveElement,
      reorder,
      addColumn,
      updateColumn,
      removeColumn,
      getQa,
      setQa,
      applyServerSchema,
      flush,
    }),
    [
      elements,
      columns,
      saveState,
      ready,
      readOnly,
      addFieldType,
      addSection,
      appendElements,
      updateElement,
      duplicateElement,
      removeElement,
      moveElement,
      reorder,
      addColumn,
      updateColumn,
      removeColumn,
      getQa,
      setQa,
      applyServerSchema,
      flush,
    ],
  );
}
