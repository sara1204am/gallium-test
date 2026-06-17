import { describe, expect, it } from 'vitest';
import { catalogKeys, isCatalogQueryKey } from './catalog-keys';

describe('catalogKeys factory', () => {
  it('produces a shared root so all factory keys are recognized', () => {
    expect(catalogKeys.all).toEqual(['catalog']);
    expect(catalogKeys.lists()).toEqual(['catalog', 'list']);
    expect(catalogKeys.byCode('GENDER')).toEqual(['catalog', 'byCode', 'GENDER']);
    expect(catalogKeys.items('cat_1')).toEqual(['catalog', 'items', 'cat_1']);
  });
});

describe('isCatalogQueryKey', () => {
  it('recognizes the new factory keys', () => {
    expect(isCatalogQueryKey(catalogKeys.all)).toBe(true);
    expect(isCatalogQueryKey(catalogKeys.byCode('CITY'))).toBe(true);
    expect(isCatalogQueryKey(catalogKeys.items('cat_1'))).toBe(true);
  });

  it('recognizes the pre-existing catalog keys across the app', () => {
    expect(isCatalogQueryKey(['catalogs'])).toBe(true);
    expect(isCatalogQueryKey(['catalogs', 'system', 'list'])).toBe(true);
    expect(isCatalogQueryKey(['catalogs', 'system', 'items', 'cat_1'])).toBe(true);
    expect(isCatalogQueryKey(['catalog-items', 'cat_1'])).toBe(true);
    expect(isCatalogQueryKey(['beneficiary-catalogs'])).toBe(true);
    expect(isCatalogQueryKey(['form-engine', 'catalogs', 'comp_1'])).toBe(true);
    expect(isCatalogQueryKey(['form-engine', 'catalog', 'cat_1'])).toBe(true);
  });

  it('does NOT match unrelated queries (so PII / other data is never persisted)', () => {
    expect(isCatalogQueryKey(['beneficiaries'])).toBe(false);
    expect(isCatalogQueryKey(['beneficiary', 'b_1'])).toBe(false);
    expect(isCatalogQueryKey(['form-engine', 'forms'])).toBe(false);
    expect(isCatalogQueryKey(['users'])).toBe(false);
  });

  it('is defensive against non-array / empty keys', () => {
    expect(isCatalogQueryKey(undefined)).toBe(false);
    expect(isCatalogQueryKey(null)).toBe(false);
    expect(isCatalogQueryKey('catalogs')).toBe(false);
    expect(isCatalogQueryKey([])).toBe(false);
  });
});
