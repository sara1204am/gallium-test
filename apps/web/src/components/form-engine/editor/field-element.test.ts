// FE-5 — unit tests for the field-element editor helpers.

import { describe, expect, it } from 'vitest';
import type { FieldElement } from '@ga10/shared';
import {
  buildStructureTree,
  collectKeys,
  isChoiceField,
  makeLeafField,
  makeSectionSentinel,
  toEditorElements,
  toSchema,
} from './field-element';

describe('makeLeafField', () => {
  it('mints a non-colliding key and an 8-hex uid', () => {
    const field = makeLeafField('text', new Set(['text_1']));
    expect(field.key).toBe('text_2');
    expect(field.uid).toMatch(/^[0-9a-f]{8}$/);
  });

  it('starts calculate fields hidden with an empty calculation', () => {
    const field = makeLeafField('calculate', new Set());
    expect(field.hidden).toBe(true);
    expect(field.calculation).toBe('');
  });

  it('starts hidden fields hidden', () => {
    expect(makeLeafField('hidden', new Set()).hidden).toBe(true);
  });
});

describe('isChoiceField', () => {
  it('recognises catalog-backed field types', () => {
    expect(isChoiceField('select')).toBe(true);
    expect(isChoiceField('multiselect')).toBe(true);
    expect(isChoiceField('radio')).toBe(true);
    expect(isChoiceField('text')).toBe(false);
  });
});

describe('toEditorElements / toSchema round-trip', () => {
  it('is lossless on the element payload', () => {
    const schema: FieldElement[] = [
      { type: 'title', text: 'a', style: 'section' },
      { type: 'text', key: 'name', uid: 'aaaaaaaa' },
    ];
    const round = toSchema(toEditorElements(schema));
    expect(round).toEqual(schema);
  });

  it('assigns a unique client id to every row', () => {
    const els = toEditorElements([
      { type: 'text', key: 'a' },
      { type: 'text', key: 'b' },
    ]);
    expect(new Set(els.map((e) => e.cid)).size).toBe(2);
  });
});

describe('collectKeys', () => {
  it('collects every leaf key, skipping section sentinels', () => {
    const els = toEditorElements([
      makeSectionSentinel(),
      { type: 'text', key: 'first' },
      { type: 'number', key: 'second' },
    ]);
    expect(collectKeys(els)).toEqual(new Set(['first', 'second']));
  });
});

describe('buildStructureTree', () => {
  it('groups leaf fields under their preceding section sentinel', () => {
    const els = toEditorElements([
      { type: 'text', key: 'top' },
      { type: 'title', text: 'Identity', style: 'section' },
      { type: 'text', key: 'name' },
      { type: 'text', key: 'dob' },
    ]);
    const tree = buildStructureTree(els);
    expect(tree).toHaveLength(2);
    expect(tree[0]?.section).toBeNull();
    expect(tree[0]?.fields.map((f) => keyOf(f.element))).toEqual(['top']);
    expect(tree[1]?.section?.text).toBe('Identity');
    expect(tree[1]?.fields.map((f) => keyOf(f.element))).toEqual(['name', 'dob']);
  });

  it('returns a single implicit node for a flat form', () => {
    const els = toEditorElements([{ type: 'text', key: 'only' }]);
    const tree = buildStructureTree(els);
    expect(tree).toHaveLength(1);
    expect(tree[0]?.section).toBeNull();
  });
});

function keyOf(el: FieldElement): string {
  return el.type === 'title' ? el.text : el.key;
}
