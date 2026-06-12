import { describe, expect, it } from 'vitest';
import { isAuthoringContainer, type FormElement } from '@ga10/shared';
import {
  collectKeys,
  flattenContainer,
  makeContainer,
  toEditorElements,
  unwrapContainer,
  wrapInContainer,
  type EditorElement,
} from './field-element';

function els(...keys: string[]): EditorElement[] {
  return toEditorElements(keys.map((key) => ({ type: 'text', key, uid: key }) as FormElement));
}

describe('container helpers (R11)', () => {
  it('makeContainer builds the right shape per type', () => {
    const children: FormElement[] = [{ type: 'text', key: 'a' } as FormElement];
    expect(makeContainer('row', children)).toEqual({ type: 'row', fields: children });
    expect(makeContainer('accordion', children)).toMatchObject({
      type: 'accordion',
      items: [{ header: '', fields: children }],
    });
    const wiz = makeContainer('wizard', children);
    expect(wiz.type).toBe('wizard');
  });

  it('wrapInContainer moves selected rows into a container at the first position', () => {
    const list = els('a', 'b', 'c');
    const sel = new Set([list[0]!.cid, list[2]!.cid]); // a and c
    const out = wrapInContainer(list, sel, 'row');
    expect(out).toHaveLength(2); // [container(a,c), b]
    const container = out[0]!.element;
    expect(isAuthoringContainer(container)).toBe(true);
    expect(flattenContainer(container as never).map((e) => (e as { key: string }).key)).toEqual([
      'a',
      'c',
    ]);
    expect((out[1]!.element as { key: string }).key).toBe('b');
  });

  it('unwrapContainer flattens a container back to top-level rows', () => {
    const list = els('a', 'b');
    const wrapped = wrapInContainer(list, new Set(list.map((e) => e.cid)), 'accordion');
    expect(wrapped).toHaveLength(1);
    const unwrapped = unwrapContainer(wrapped, wrapped[0]!.cid);
    expect(unwrapped).toHaveLength(2);
    expect(unwrapped.map((e) => (e.element as { key: string }).key)).toEqual(['a', 'b']);
  });

  it('collectKeys descends into containers (no nested-key collisions)', () => {
    const withContainer: EditorElement[] = [
      ...els('outer'),
      {
        cid: 'c1',
        element: makeContainer('row', [
          { type: 'text', key: 'nestedA' } as FormElement,
          { type: 'text', key: 'nestedB' } as FormElement,
        ]),
      },
    ];
    const keys = collectKeys(withContainer);
    expect(keys.has('outer')).toBe(true);
    expect(keys.has('nestedA')).toBe(true);
    expect(keys.has('nestedB')).toBe(true);
  });

  it('flattenContainer walks nested containers', () => {
    const nested = makeContainer('tabs', [
      makeContainer('row', [{ type: 'text', key: 'deep' } as FormElement]),
    ]);
    const flat = flattenContainer(nested).map((e) => (e as { type: string; key?: string }));
    expect(flat.some((e) => e.key === 'deep')).toBe(true);
  });
});
