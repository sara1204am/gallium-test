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
    expect(section?.name).toMatch(/^__section_/);
    expect(name).toMatchObject({ name: 'name', type: 'text', label: 'Name' });
    expect(age).toMatchObject({ name: 'age', type: 'number' });
  });

  it('accepts editor { element } row wrappers', () => {
    const out = lowerSchema([{ element: leaf({ key: 'x' }) }]);
    expect(out[0]?.name).toBe('x');
  });

  it('is deterministic — same input, same output', () => {
    const elements: FieldElement[] = [leaf({ key: 'a' }), leaf({ key: 'b' })];
    expect(lowerSchema(elements)).toEqual(lowerSchema(elements));
  });
});
