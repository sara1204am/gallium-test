// Form Engine — Catalogs usage-classification unit test.
//
// Pure logic: derive each catalog's "Used as" bucket from the workbench forms'
// field bindings (single-choice → dropdown, multi-choice → list, both → mixed,
// none → unused).

import { describe, expect, it } from 'vitest';
import type { WorkbenchForm } from '@ga10/shared';
import { computeCatalogUsage, usageForCatalog } from './usage';

function form(schema: unknown[]): WorkbenchForm {
  return { schema } as unknown as WorkbenchForm;
}

describe('computeCatalogUsage', () => {
  it('classifies single-choice bindings as dropdown', () => {
    const usage = computeCatalogUsage([
      form([{ type: 'select', key: 'country', catalogCode: 'countries' }]),
      form([{ type: 'radio', key: 'gender', catalogCode: 'genders' }]),
    ]);
    expect(usage.get('countries')).toBe('dropdown');
    expect(usage.get('genders')).toBe('dropdown');
  });

  it('classifies multi-choice bindings as list', () => {
    const usage = computeCatalogUsage([
      form([{ type: 'multiselect', key: 'langs', catalogCode: 'languages' }]),
    ]);
    expect(usage.get('languages')).toBe('list');
  });

  it('classifies a catalog used both ways as mixed', () => {
    const usage = computeCatalogUsage([
      form([{ type: 'select', key: 'a', catalogCode: 'countries' }]),
      form([{ type: 'multiselect', key: 'b', catalogCode: 'countries' }]),
    ]);
    expect(usage.get('countries')).toBe('mixed');
  });

  it('omits catalogs never referenced (treated as unused by the resolver)', () => {
    const usage = computeCatalogUsage([
      form([{ type: 'text', key: 'name' }]),
      form([{ type: 'number', key: 'age', catalogCode: 'unused_on_nonchoice' }]),
    ]);
    expect(usage.has('countries')).toBe(false);
    // A catalogCode on a non-choice field does not register a binding.
    expect(usage.has('unused_on_nonchoice')).toBe(false);
    expect(usageForCatalog('countries', usage)).toBe('unused');
  });

  it('ignores section sentinels and forms without an array schema', () => {
    const usage = computeCatalogUsage([
      { schema: null } as unknown as WorkbenchForm,
      form([
        { type: 'title', text: 'Group', style: 'section' },
        { type: 'select', key: 'c', catalogCode: 'countries' },
      ]),
    ]);
    expect(usage.get('countries')).toBe('dropdown');
  });
});
