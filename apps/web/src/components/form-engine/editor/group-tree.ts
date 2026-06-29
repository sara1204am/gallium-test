// Form Engine — Editor group-tree helpers.
//
// Containers (row/column/accordion/tabs/wizard) are single elements in the flat
// `EditorElement[]` whose CHILDREN live nested inside the element
// (`container.fields` / `.columns[i].fields` / …). To render groups as
// expandable nested rows AND let the user move / reorder / drag fields in and
// out of a group, we need to:
//   • flatten the (one-level-nested) tree into an ordered list of render rows,
//   • address any row by a stable id, and
//   • move / remove / insert a node by location, rebuilding the affected
//     container immutably (top-level cids on untouched rows are preserved).
//
// Nested child rows get a stable client id via a WeakMap keyed by the element
// OBJECT — moves reuse the same object so the id is stable; edits transfer the
// id onto the replacement object (see `transferCid`) so selection survives.
//
// Pure module — no React, unit-testable.

import {
  isAuthoringContainer,
  isLeafField,
  type AuthoringContainer,
  type FormElement,
} from '@ga10/shared';
import {
  containerChildGroups,
  nextCid,
  type EditorElement,
} from './field-element';

// ── Stable ids for nested element objects ────────────────────────────────────
const nestedCidMap = new WeakMap<object, string>();

/** Stable client id for a nested element object (minted once per object). */
export function cidFor(element: FormElement): string {
  let id = nestedCidMap.get(element);
  if (!id) {
    id = nextCid();
    nestedCidMap.set(element, id);
  }
  return id;
}

/** Carry a nested id from an old element object onto its replacement (on edit). */
export function transferCid(from: FormElement, to: FormElement): void {
  const id = nestedCidMap.get(from);
  if (id) nestedCidMap.set(to, id);
}

/** Rebuild a container with new child groups (one array per slot), preserving meta. */
export function withChildGroups(
  c: AuthoringContainer,
  groups: FormElement[][],
): AuthoringContainer {
  switch (c.type) {
    case 'row':
      return { ...c, fields: groups[0] ?? [] };
    case 'column':
      return { ...c, columns: c.columns.map((s, i) => ({ ...s, fields: groups[i] ?? [] })) };
    case 'accordion':
      return { ...c, items: c.items.map((s, i) => ({ ...s, fields: groups[i] ?? [] })) };
    case 'tabs':
      return { ...c, tabs: c.tabs.map((s, i) => ({ ...s, fields: groups[i] ?? [] })) };
    case 'wizard':
      return { ...c, steps: c.steps.map((s, i) => ({ ...s, fields: groups[i] ?? [] })) };
  }
}

// ── Render rows ───────────────────────────────────────────────────────────────

export interface RenderRow {
  /** Stable id: top-level rows use their EditorElement cid; nested use `cidFor`. */
  id: string;
  element: FormElement;
  /** 0 = top level, 1 = inside a container slot. */
  depth: number;
  /** Parent container id (a top-level cid) when nested, else null. */
  parentId: string | null;
  /** Slot index within the parent container (0 for `row`). */
  slot: number;
  /** Index within the slot (or top-level index). */
  index: number;
  /** Slot-scoped sibling count (for move up/down bounds). */
  siblingCount: number;
  isContainer: boolean;
}

/**
 * Flatten the top-level list into ordered render rows. A container row is
 * followed by its children (one level deep — the common authoring shape).
 */
export function flattenForRender(elements: EditorElement[]): RenderRow[] {
  const rows: RenderRow[] = [];
  elements.forEach((e, topIdx) => {
    const isContainer = isAuthoringContainer(e.element);
    rows.push({
      id: e.cid,
      element: e.element,
      depth: 0,
      parentId: null,
      slot: 0,
      index: topIdx,
      siblingCount: elements.length,
      isContainer,
    });
    if (isContainer) {
      const groups = containerChildGroups(e.element as AuthoringContainer);
      groups.forEach((group, slot) => {
        group.forEach((child, idx) => {
          rows.push({
            id: cidFor(child),
            element: child,
            depth: 1,
            parentId: e.cid,
            slot,
            index: idx,
            siblingCount: group.length,
            isContainer: isAuthoringContainer(child),
          });
        });
      });
    }
  });
  return rows;
}

// ── Location + mutation ───────────────────────────────────────────────────────

export type NodeLoc =
  | { top: true; index: number }
  | { top: false; containerCid: string; slot: number; index: number };

/** Resolve a render-row id to its location in the tree (one level deep). */
export function findLoc(elements: EditorElement[], id: string): NodeLoc | null {
  const topIdx = elements.findIndex((e) => e.cid === id);
  if (topIdx >= 0) return { top: true, index: topIdx };
  for (const e of elements) {
    if (!isAuthoringContainer(e.element)) continue;
    const groups = containerChildGroups(e.element);
    for (let slot = 0; slot < groups.length; slot += 1) {
      const arr = groups[slot] ?? [];
      const idx = arr.findIndex((c) => cidFor(c) === id);
      if (idx >= 0) return { top: false, containerCid: e.cid, slot, index: idx };
    }
  }
  return null;
}

/** Remove the element at `loc`, returning the new list + the removed element. */
export function removeAt(
  elements: EditorElement[],
  loc: NodeLoc,
): { next: EditorElement[]; removed: FormElement | null } {
  if (loc.top) {
    const removed = elements[loc.index]?.element ?? null;
    return { next: elements.filter((_, i) => i !== loc.index), removed };
  }
  let removed: FormElement | null = null;
  const next = elements.map((e) => {
    if (e.cid !== loc.containerCid || !isAuthoringContainer(e.element)) return e;
    const groups = containerChildGroups(e.element).map((g) => g.slice());
    const arr = groups[loc.slot];
    if (arr) {
      removed = arr[loc.index] ?? null;
      arr.splice(loc.index, 1);
    }
    return { ...e, element: withChildGroups(e.element, groups) };
  });
  return { next, removed };
}

/** Insert `element` at `loc` (index is the desired final position in its slot). */
export function insertAt(
  elements: EditorElement[],
  loc: NodeLoc,
  element: FormElement,
): EditorElement[] {
  if (loc.top) {
    const row: EditorElement = { cid: nextCid(), element };
    const next = elements.slice();
    next.splice(loc.index, 0, row);
    return next;
  }
  return elements.map((e) => {
    if (e.cid !== loc.containerCid || !isAuthoringContainer(e.element)) return e;
    const groups = containerChildGroups(e.element).map((g) => g.slice());
    const arr = groups[loc.slot] ?? [];
    arr.splice(loc.index, 0, element);
    groups[loc.slot] = arr;
    return { ...e, element: withChildGroups(e.element, groups) };
  });
}

/** Replace the element at `loc` with `nextEl` (used by updateElement for nested). */
export function replaceAt(
  elements: EditorElement[],
  loc: NodeLoc,
  nextEl: FormElement,
): EditorElement[] {
  if (loc.top) {
    return elements.map((e, i) => (i === loc.index ? { ...e, element: nextEl } : e));
  }
  return elements.map((e) => {
    if (e.cid !== loc.containerCid || !isAuthoringContainer(e.element)) return e;
    const groups = containerChildGroups(e.element).map((g) => g.slice());
    const arr = groups[loc.slot];
    if (arr) arr[loc.index] = nextEl;
    return { ...e, element: withChildGroups(e.element, groups) };
  });
}

/** Get the element at `loc`. */
export function elementAt(elements: EditorElement[], loc: NodeLoc): FormElement | null {
  if (loc.top) return elements[loc.index]?.element ?? null;
  const c = elements.find((e) => e.cid === loc.containerCid);
  if (!c || !isAuthoringContainer(c.element)) return null;
  return containerChildGroups(c.element)[loc.slot]?.[loc.index] ?? null;
}

/** Move a node by id one step within its OWN slot (clamped). */
export function moveWithinSlot(
  elements: EditorElement[],
  id: string,
  direction: -1 | 1,
): EditorElement[] {
  const loc = findLoc(elements, id);
  if (!loc) return elements;
  const target = loc.index + direction;
  const el = elementAt(elements, loc);
  if (!el) return elements;
  const { next } = removeAt(elements, loc);
  // After removal, re-resolve insertion index within the same slot.
  const insertLoc: NodeLoc = loc.top
    ? { top: true, index: Math.max(0, target) }
    : { top: false, containerCid: loc.containerCid, slot: loc.slot, index: Math.max(0, target) };
  return insertAt(next, insertLoc, el);
}

/**
 * Reorder/move a node onto the position of another row (dnd). `fromId` moves to
 * just before `toId` in `toId`'s slot. If `toId` is a container header, the node
 * drops into the container's first slot (drag INTO a group).
 */
export function moveOnto(
  elements: EditorElement[],
  fromId: string,
  toId: string,
  opts: { intoContainer?: boolean } = {},
): EditorElement[] {
  if (fromId === toId) return elements;
  const fromLoc = findLoc(elements, fromId);
  const toLoc = findLoc(elements, toId);
  if (!fromLoc || !toLoc) return elements;
  const moved = elementAt(elements, fromLoc);
  if (!moved) return elements;

  // Dropping onto a container header → into its first slot (start).
  if (opts.intoContainer) {
    const headerIsTop = toLoc.top;
    const containerCid = headerIsTop ? elements[toLoc.index]?.cid : null;
    if (containerCid) {
      const { next } = removeAt(elements, fromLoc);
      return insertAt(next, { top: false, containerCid, slot: 0, index: 0 }, moved);
    }
  }

  const { next } = removeAt(elements, fromLoc);
  // Re-resolve the target after removal (indices may shift).
  const toLoc2 = findLoc(next, toId);
  if (!toLoc2) {
    // Target was the removed node's only sibling context; append at top.
    return insertAt(next, { top: true, index: next.length }, moved);
  }
  return insertAt(next, toLoc2, moved);
}

/** Duplicate a leaf node by id within its slot (caller supplies the clone). */
export function duplicateAt(
  elements: EditorElement[],
  id: string,
  clone: FormElement,
): EditorElement[] {
  const loc = findLoc(elements, id);
  if (!loc) return elements;
  const insertLoc: NodeLoc = loc.top
    ? { top: true, index: loc.index + 1 }
    : { top: false, containerCid: loc.containerCid, slot: loc.slot, index: loc.index + 1 };
  return insertAt(elements, insertLoc, clone);
}

/** True when an id addresses a leaf field anywhere in the tree. */
export function isLeafId(elements: EditorElement[], id: string): boolean {
  const loc = findLoc(elements, id);
  if (!loc) return false;
  const el = elementAt(elements, loc);
  return el != null && isLeafField(el);
}
