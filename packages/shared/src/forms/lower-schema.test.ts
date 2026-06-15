import { describe, expect, it } from 'vitest';
import type { FieldElement, LeafField } from '../types/form-engine';
import { lowerLeaf, lowerSchema } from './lower-schema';

const leaf = (over: Partial<LeafField> = {}): LeafField => ({
  type: 'text',
  key: 'field1',
  ...over,
});

describe('lowerLeaf — authoring → runtime', () => {
  it('maps key → name and defaults the label to the key', () => {
    const f = lowerLeaf(leaf({ key: 'firstName' }));
    expect(f.name).toBe('firstName');
    expect(f.label).toBe('firstName');
    expect(f.type).toBe('text');
  });

  it('uses the explicit label when present', () => {
    expect(lowerLeaf(leaf({ label: 'First name' })).label).toBe('First name');
  });

  it('resolves a default-locale translation label', () => {
    const f = lowerLeaf(
      leaf({ label: 'k.first', translations: { en: { label: 'First name' } } }),
      { defaultLocale: 'en' },
    );
    expect(f.label).toBe('First name');
  });

  it('hoists validators.required to a top-level boolean', () => {
    expect(lowerLeaf(leaf({ validators: { required: true } })).required).toBe(true);
    expect(lowerLeaf(leaf({})).required).toBeUndefined();
  });

  it('maps the authoring type aliases (upload→file, editor→rich-text)', () => {
    expect(lowerLeaf(leaf({ type: 'upload' })).type).toBe('file');
    expect(lowerLeaf(leaf({ type: 'editor' })).type).toBe('rich-text');
  });

  it('resolves inline options, dropping deprecated ones', () => {
    const f = lowerLeaf(
      leaf({
        type: 'select',
        options: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B', deprecated: true },
        ],
      }),
    );
    expect(f.options).toEqual([{ value: 'a', label: 'A' }]);
  });

  it('resolves catalog-backed options from opts.catalogs', () => {
    const f = lowerLeaf(leaf({ type: 'select', catalogCode: 'countries' }), {
      catalogs: { countries: [{ code: 'US', label: 'United States' }] },
    });
    expect(f.options).toEqual([{ value: 'US', label: 'United States' }]);
    expect(f.catalog).toEqual({ catalog: 'countries' });
  });

  it('carries a cascading dependsOn into the catalog ref', () => {
    const f = lowerLeaf(
      leaf({ type: 'select', catalogCode: 'cities', dependsOn: { field: 'country' } }),
    );
    expect(f.catalog).toEqual({ catalog: 'cities', dependsOn: ['country'] });
  });

  it('passes XLSForm relevant through as the legacy visibleIf string', () => {
    const f = lowerLeaf(leaf({ validators: { relevant: '{age} > 18' } }));
    expect(f.visibleIf).toBe('{age} > 18');
  });

  it('passes a structured showOn through when authored directly', () => {
    const showOn = { condition: { field: 'age', operator: 'gte' as const, value: 18 } };
    const f = lowerLeaf({ ...leaf(), showOn } as LeafField);
    expect(f.showOn).toEqual(showOn);
  });

  it('carries style cosmetics and defaultValue', () => {
    const f = lowerLeaf(leaf({ default: 'x', style: { labelWeight: 'bold' } }));
    expect(f.defaultValue).toBe('x');
    expect(f.style).toEqual({ labelWeight: 'bold' });
  });
});

describe('lowerSchema — whole schema', () => {
  it('lowers leaves and turns section sentinels into section heading fields', () => {
    const elements: FieldElement[] = [
      { type: 'title', text: 'Personal', style: 'section' },
      leaf({ key: 'name', label: 'Name' }),
      leaf({ key: 'age', type: 'number' }),
    ];
    const out = lowerSchema(elements);
    expect(out).toHaveLength(3);
    const [section, name, age] = out;
    expect(section).toMatchObject({ type: 'section', label: 'Personal' });
    expect((section as { name?: string })?.name).toMatch(/^__section_/);
    expect(name).toMatchObject({ name: 'name', type: 'text', label: 'Name' });
    expect(age).toMatchObject({ name: 'age', type: 'number' });
  });

  it('accepts editor { element } row wrappers', () => {
    const out = lowerSchema([{ element: leaf({ key: 'x' }) }]);
    expect((out[0] as { name?: string })?.name).toBe('x');
  });

  it('is deterministic — same input, same output', () => {
    const elements: FieldElement[] = [leaf({ key: 'a' }), leaf({ key: 'b' })];
    expect(lowerSchema(elements)).toEqual(lowerSchema(elements));
  });
});

describe('lowerSchema — authoring containers recurse (R11)', () => {
  it('lowers a row container with nested leaves', () => {
    const out = lowerSchema([
      { type: 'row', fields: [leaf({ key: 'a' }), leaf({ key: 'b' })] },
    ] as never);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      type: 'row',
      fields: [{ name: 'a', type: 'text' }, { name: 'b', type: 'text' }],
    });
  });

  it('lowers a wizard with steps of nested leaves', () => {
    const out = lowerSchema([
      {
        type: 'wizard',
        validateOnNext: true,
        steps: [
          { key: 's1', label: 'One', fields: [leaf({ key: 'a' })] },
          { key: 's2', label: 'Two', fields: [leaf({ key: 'b', type: 'number' })] },
        ],
      },
    ] as never);
    const wiz = out[0] as { type: string; validateOnNext?: boolean; steps: Array<{ fields: unknown[] }> };
    expect(wiz.type).toBe('wizard');
    expect(wiz.validateOnNext).toBe(true);
    expect(wiz.steps[0]?.fields[0]).toMatchObject({ name: 'a', type: 'text' });
    expect(wiz.steps[1]?.fields[0]).toMatchObject({ name: 'b', type: 'number' });
  });

  it('lowers nested containers (tabs > row > leaf)', () => {
    const out = lowerSchema([
      {
        type: 'tabs',
        tabs: [
          { key: 't1', header: 'T1', fields: [{ type: 'row', fields: [leaf({ key: 'deep' })] }] },
        ],
      },
    ] as never);
    const tabs = out[0] as { type: string; tabs: Array<{ fields: Array<{ type: string; fields: unknown[] }> }> };
    expect(tabs.type).toBe('tabs');
    expect(tabs.tabs[0]?.fields[0]?.type).toBe('row');
    expect(tabs.tabs[0]?.fields[0]?.fields[0]).toMatchObject({ name: 'deep' });
  });
});
