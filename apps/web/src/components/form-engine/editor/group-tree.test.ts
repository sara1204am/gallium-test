import { describe, expect, it } from 'vitest';
import {
  isAuthoringContainer,
  type AuthoringContainer,
  type LeafField,
} from '@ga10/shared';
import type { EditorElement } from './field-element';
import {
  cidFor,
  findLoc,
  flattenForRender,
  moveOnto,
  moveWithinSlot,
  removeAt,
} from './group-tree';

const field = (key: string): LeafField => ({
  type: 'text',
  key,
  uid: `${key}uid`,
  label: key,
});

const row = (children: LeafField[]): AuthoringContainer => ({
  type: 'row',
  fields: children,
});

function build(): EditorElement[] {
  return [
    { cid: 'c1', element: row([field('a'), field('b')]) },
    { cid: 'c2', element: field('c') },
  ];
}

/** The nested child element objects (for their stable cidFor ids). */
function childIds(elements: EditorElement[]): { a: string; b: string } {
  const container = elements[0]!.element as AuthoringContainer;
  const fields = (container as { fields: LeafField[] }).fields;
  return { a: cidFor(fields[0]!), b: cidFor(fields[1]!) };
}

describe('group-tree', () => {
  it('flattens containers followed by their nested children', () => {
    const els = build();
    const rows = flattenForRender(els);
    expect(rows.map((r) => ({ depth: r.depth, parent: r.parentId }))).toEqual([
      { depth: 0, parent: null },
      { depth: 1, parent: 'c1' },
      { depth: 1, parent: 'c1' },
      { depth: 0, parent: null },
    ]);
  });

  it('locates top-level and nested rows by id', () => {
    const els = build();
    const { a } = childIds(els);
    expect(findLoc(els, 'c2')).toEqual({ top: true, index: 1 });
    expect(findLoc(els, a)).toEqual({
      top: false,
      containerCid: 'c1',
      slot: 0,
      index: 0,
    });
  });

  it('reorders a field within its container slot', () => {
    const els = build();
    const { a } = childIds(els);
    const next = moveWithinSlot(els, a, 1); // move 'a' down past 'b'
    const fields = (next[0]!.element as { fields: LeafField[] }).fields;
    expect(fields.map((f) => f.key)).toEqual(['b', 'a']);
  });

  it('drags a top-level field INTO a container group', () => {
    const els = build();
    const next = moveOnto(els, 'c2', 'c1', { intoContainer: true });
    // 'c' is now the first child of the container; top level has only the group.
    expect(next).toHaveLength(1);
    const fields = (next[0]!.element as { fields: LeafField[] }).fields;
    expect(fields.map((f) => f.key)).toEqual(['c', 'a', 'b']);
  });

  it('removes a nested field, leaving the container intact', () => {
    const els = build();
    const { a } = childIds(els);
    const loc = findLoc(els, a)!;
    const { next, removed } = removeAt(els, loc);
    expect((removed as LeafField).key).toBe('a');
    expect(isAuthoringContainer(next[0]!.element)).toBe(true);
    const fields = (next[0]!.element as { fields: LeafField[] }).fields;
    expect(fields.map((f) => f.key)).toEqual(['b']);
  });
});
