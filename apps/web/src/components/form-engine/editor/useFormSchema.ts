'use client';

// Form Engine editor — schema-state hook.
//
// FE-5 (visual schema editor). Owns the live, editable `EditorElement[]`
// for the canvas: add / remove / duplicate / reorder fields + section
// sentinels, per-field updates, dirty tracking, and a bounded local
// undo/redo stack. The server-backed undo log (FE-2) is layered on top in
// the editor component; this hook is the in-memory working copy.

import { useCallback, useMemo, useRef, useState } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import {
  isLeafField,
  type FieldElement,
  type FormEngineFieldType,
  type LeafField,
} from '@ga10/shared';
import {
  buildStructureTree,
  cloneElement,
  collectKeys,
  generateUid,
  makeLeafField,
  makeSectionSentinel,
  toEditorElements,
  toSchema,
  type EditorElement,
  type StructureNode,
} from './field-element';

/** Max entries kept in the local undo/redo stacks. */
const HISTORY_LIMIT = 50;

/** Public surface of the schema-state hook. */
export interface UseFormSchemaResult {
  /** The live editor elements (field rows + section sentinels). */
  elements: EditorElement[];
  /** Structure-tree view of `elements`. */
  structure: StructureNode[];
  /** True when the working copy differs from the last reset. */
  dirty: boolean;
  /** Local-history availability. */
  canUndo: boolean;
  canRedo: boolean;

  /** Append a leaf field of `type`, optionally after a given cid. */
  addField: (type: FormEngineFieldType, afterCid: string | null) => string;
  /** Append a section sentinel, optionally after a given cid. */
  addSection: (afterCid: string | null) => string;
  /** Remove the element with the given cid. */
  removeElement: (cid: string) => void;
  /** Duplicate the element with the given cid; returns the new cid. */
  duplicateElement: (cid: string) => string | null;
  /** Replace the element at `cid` with `next`. */
  updateElement: (cid: string, next: FieldElement) => void;
  /** Move element from one index to another (drag-reorder). */
  moveElement: (fromCid: string, toCid: string) => void;
  /** Nudge an element up/down by one slot. */
  nudgeElement: (cid: string, direction: -1 | 1) => void;

  /** Replace the whole working copy (used by undo/redo + version restore). */
  reset: (schema: FieldElement[]) => void;
  /** Mark the current state clean (call after a successful save). */
  markClean: () => void;
  /** Local undo / redo. */
  undo: () => void;
  redo: () => void;
}

/** Manage the editable schema for one workbench form. */
export function useFormSchema(initial: FieldElement[]): UseFormSchemaResult {
  const [elements, setElements] = useState<EditorElement[]>(() =>
    toEditorElements(initial),
  );
  const [dirty, setDirty] = useState(false);
  const undoStack = useRef<EditorElement[][]>([]);
  const redoStack = useRef<EditorElement[][]>([]);
  const [historyTick, setHistoryTick] = useState(0);

  /** Push the current state onto the undo stack before a mutation. */
  const pushHistory = useCallback((snapshot: EditorElement[]) => {
    undoStack.current = [...undoStack.current, snapshot].slice(-HISTORY_LIMIT);
    redoStack.current = [];
    setHistoryTick((t) => t + 1);
  }, []);

  /** Apply a mutation: snapshot, transform, mark dirty. */
  const mutate = useCallback(
    (transform: (prev: EditorElement[]) => EditorElement[]) => {
      setElements((prev) => {
        pushHistory(prev);
        return transform(prev);
      });
      setDirty(true);
    },
    [pushHistory],
  );

  const addField = useCallback(
    (type: FormEngineFieldType, afterCid: string | null): string => {
      const newCid = `fe-el-new-${type}-${Date.now()}`;
      mutate((prev) => {
        const field = makeLeafField(type, collectKeys(prev));
        const row: EditorElement = { cid: newCid, element: field };
        return insertAfter(prev, row, afterCid);
      });
      return newCid;
    },
    [mutate],
  );

  const addSection = useCallback(
    (afterCid: string | null): string => {
      const newCid = `fe-el-new-section-${Date.now()}`;
      mutate((prev) => {
        const row: EditorElement = { cid: newCid, element: makeSectionSentinel() };
        return insertAfter(prev, row, afterCid);
      });
      return newCid;
    },
    [mutate],
  );

  const removeElement = useCallback(
    (cid: string) => {
      mutate((prev) => prev.filter((e) => e.cid !== cid));
    },
    [mutate],
  );

  const duplicateElement = useCallback(
    (cid: string): string | null => {
      const idx = elements.findIndex((e) => e.cid === cid);
      if (idx === -1) return null;
      const newCid = `fe-el-dup-${Date.now()}`;
      mutate((prev) => {
        const src = prev[idx];
        if (!src) return prev;
        const cloned = cloneElement(src.element);
        if (isLeafField(cloned)) {
          const keys = collectKeys(prev);
          let key = `${cloned.key}_copy`;
          while (keys.has(key)) key = `${key}_copy`;
          const dup: LeafField = { ...cloned, key, uid: generateUid() };
          delete dup.catalogCode;
          const next = [...prev];
          next.splice(idx + 1, 0, { cid: newCid, element: dup });
          return next;
        }
        const next = [...prev];
        next.splice(idx + 1, 0, { cid: newCid, element: cloned });
        return next;
      });
      return newCid;
    },
    [elements, mutate],
  );

  const updateElement = useCallback(
    (cid: string, next: FieldElement) => {
      mutate((prev) =>
        prev.map((e) => (e.cid === cid ? { ...e, element: next } : e)),
      );
    },
    [mutate],
  );

  const moveElement = useCallback(
    (fromCid: string, toCid: string) => {
      if (fromCid === toCid) return;
      mutate((prev) => {
        const from = prev.findIndex((e) => e.cid === fromCid);
        const to = prev.findIndex((e) => e.cid === toCid);
        if (from === -1 || to === -1) return prev;
        return arrayMove(prev, from, to);
      });
    },
    [mutate],
  );

  const nudgeElement = useCallback(
    (cid: string, direction: -1 | 1) => {
      mutate((prev) => {
        const idx = prev.findIndex((e) => e.cid === cid);
        const target = idx + direction;
        if (idx === -1 || target < 0 || target >= prev.length) return prev;
        return arrayMove(prev, idx, target);
      });
    },
    [mutate],
  );

  const reset = useCallback((schema: FieldElement[]) => {
    setElements(toEditorElements(schema));
    undoStack.current = [];
    redoStack.current = [];
    setDirty(false);
    setHistoryTick((t) => t + 1);
  }, []);

  const markClean = useCallback(() => setDirty(false), []);

  const undo = useCallback(() => {
    setElements((prev) => {
      const last = undoStack.current[undoStack.current.length - 1];
      if (!last) return prev;
      undoStack.current = undoStack.current.slice(0, -1);
      redoStack.current = [...redoStack.current, prev].slice(-HISTORY_LIMIT);
      setHistoryTick((t) => t + 1);
      return last;
    });
    setDirty(true);
  }, []);

  const redo = useCallback(() => {
    setElements((prev) => {
      const next = redoStack.current[redoStack.current.length - 1];
      if (!next) return prev;
      redoStack.current = redoStack.current.slice(0, -1);
      undoStack.current = [...undoStack.current, prev].slice(-HISTORY_LIMIT);
      setHistoryTick((t) => t + 1);
      return next;
    });
    setDirty(true);
  }, []);

  const structure = useMemo(() => buildStructureTree(elements), [elements]);

  const canUndo = useMemo(
    () => historyTick >= 0 && undoStack.current.length > 0,
    [historyTick],
  );
  const canRedo = useMemo(
    () => historyTick >= 0 && redoStack.current.length > 0,
    [historyTick],
  );

  return {
    elements,
    structure,
    dirty,
    canUndo,
    canRedo,
    addField,
    addSection,
    removeElement,
    duplicateElement,
    updateElement,
    moveElement,
    nudgeElement,
    reset,
    markClean,
    undo,
    redo,
  };
}

/** The persistable schema array — re-exported for the editor save path. */
export function schemaOf(result: Pick<UseFormSchemaResult, 'elements'>): FieldElement[] {
  return toSchema(result.elements);
}

/** Insert `row` directly after `afterCid`, or append when `afterCid` is null. */
function insertAfter(
  list: EditorElement[],
  row: EditorElement,
  afterCid: string | null,
): EditorElement[] {
  if (afterCid === null) return [...list, row];
  const idx = list.findIndex((e) => e.cid === afterCid);
  if (idx === -1) return [...list, row];
  const next = [...list];
  next.splice(idx + 1, 0, row);
  return next;
}
