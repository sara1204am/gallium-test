import { describe, it, expect } from 'vitest';
import type { FieldElement } from '@ga10/shared';
import { toRenderFields } from './preview-adapter';

describe('preview-adapter — toRenderFields', () => {
  it('maps the 14 authoring field types to runtime field types', () => {
    const elements: FieldElement[] = [
      { type: 'text', key: 'a' },
      { type: 'textarea', key: 'b' },
      { type: 'number', key: 'c' },
      { type: 'select', key: 'd' },
      { type: 'multiselect', key: 'e' },
      { type: 'radio', key: 'f' },
      { type: 'checkbox', key: 'g' },
      { type: 'datetime', key: 'h' },
      { type: 'rating', key: 'i' },
      { type: 'upload', key: 'j' },
      { type: 'editor', key: 'k' },
      { type: 'message', key: 'l' },
      { type: 'calculate', key: 'm' },
      { type: 'hidden', key: 'n' },
    ];
    const out = toRenderFields(elements);
    expect(out.map((f) => f.type)).toEqual([
      'text',
      'textarea',
      'number',
      'select',
      'multiselect',
      'radio',
      'checkbox',
      'datetime',
      'rating',
      'file', // upload → file
      'rich-text', // editor → rich-text
      'message',
      'calculate',
      'hidden',
    ]);
  });

  it('turns a section sentinel into a display-only section field', () => {
    const elements: FieldElement[] = [
      { type: 'title', text: 'Personal details', style: 'section' },
      { type: 'text', key: 'name' },
    ];
    const out = toRenderFields(elements);
    expect(out[0]).toMatchObject({ type: 'section', label: 'Personal details' });
    expect(out[1]).toMatchObject({ type: 'text', name: 'name' });
  });

  it('carries required from validators and uses key as the field name', () => {
    const out = toRenderFields([
      { type: 'text', key: 'email', label: 'Email', validators: { required: true } },
    ]);
    expect(out[0]).toMatchObject({ name: 'email', label: 'Email', required: true });
  });

  it('resolves inline options and drops deprecated ones', () => {
    const out = toRenderFields([
      {
        type: 'select',
        key: 'color',
        options: [
          { value: 'r', label: 'Red' },
          { value: 'x', label: 'Old', deprecated: true },
        ],
      },
    ]);
    expect((out[0] as { options?: unknown }).options).toEqual([{ value: 'r', label: 'Red' }]);
  });

  it('resolves catalog-backed options from the provided catalog map', () => {
    const out = toRenderFields(
      [{ type: 'select', key: 'city', catalogCode: 'cities' }],
      { cities: [{ code: 'NYC', label: 'New York' }] },
    );
    expect((out[0] as { options?: unknown }).options).toEqual([{ value: 'NYC', label: 'New York' }]);
    expect((out[0] as { catalog?: unknown }).catalog).toEqual({ catalog: 'cities' });
  });

  it('accepts editor row wrappers ({ element })', () => {
    const out = toRenderFields([{ element: { type: 'text', key: 'wrapped' } }]);
    expect(out[0]).toMatchObject({ name: 'wrapped', type: 'text' });
  });
});
